-- =====================================================================
--  KEAMANAN PORTAL DATA DIGITAL PMI SUMBAR
--  Cara pakai: buka Supabase > SQL Editor > New query > tempel > Run.
--  Aman dijalankan berulang kali (tidak akan merusak data).
--
--  BAGIAN 1  WAJIB. Menutup celah "pengguna biasa bisa menjadikan dirinya admin".
--  BAGIAN 2  DIREKOMENDASIKAN. Akun baru hanya bisa MELIHAT data (viewer).
--            Jangan dijalankan jika project Supabase ini dipakai bersama web Surat
--            (lihat catatan di awal Bagian 2).
--  BAGIAN 3  Periksa daftar akun dan admin (hanya membaca, tidak mengubah apa pun).
-- =====================================================================


-- =====================================================================
--  BAGIAN 1 (WAJIB)
-- =====================================================================

-- 1a. Hanya admin yang boleh mengubah kolom "role". Akun biasa yang mencoba
--     mengubah role-nya sendiri akan diabaikan (role tetap seperti semula).
--     Kolom organisasi_id (PMI yang dipegang operator, jika ada) juga dijaga sama.
--     Perintah dari SQL Editor (tanpa login pengguna) tetap boleh, jadi Anda
--     masih bisa mengangkat admin lewat SQL.
create or replace function public.pd_jaga_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    new.role := old.role;
    new := jsonb_populate_record(new, jsonb_build_object('organisasi_id', to_jsonb(old) -> 'organisasi_id'));
  end if;
  return new;
end $$;

drop trigger if exists trg_pd_jaga_role on public.profiles;
create trigger trg_pd_jaga_role
  before update on public.profiles
  for each row execute procedure public.pd_jaga_role();

-- 1b. Kebijakan "update profil sendiri": baris yang diubah harus tetap milik sendiri.
drop policy if exists "User bisa update profil sendiri" on public.profiles;
create policy "User bisa update profil sendiri" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- 1c. Admin boleh mengubah profil akun lain (misalnya mengatur role di halaman Data User).
drop policy if exists "Admin bisa update profil" on public.profiles;
create policy "Admin bisa update profil" on public.profiles
  for update
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));


-- =====================================================================
--  BAGIAN 2 (DIREKOMENDASIKAN): akun baru = viewer (hanya melihat)
--
--  CATATAN PENTING: jalankan bagian ini HANYA jika project Supabase ini khusus
--  Portal Data. Jika dipakai bersama web Surat, LEWATI bagian ini, karena
--  akun baru di web Surat juga akan menjadi viewer.
--  Jika project khusus Portal Data, jalankan Bagian 2 apa adanya.
-- =====================================================================

-- 2a. Izinkan peran "viewer" (hanya melihat) dan "operator" (pengelola relawan satu PMI).
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.profiles'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
  alter table public.profiles
    add constraint profiles_role_check check (role in ('admin', 'operator', 'petugas', 'viewer'));
end $$;

-- 2b. Setiap akun yang baru mendaftar otomatis menjadi "viewer".
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nama_lengkap, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'nama_lengkap', new.email), 'viewer')
  on conflict (id) do nothing;
  return new;
end $$;

-- 2c. Viewer tidak boleh menambah / mengubah / menghapus data di tabel-tabel Portal Data.
create or replace function public.pd_blok_viewer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and exists (select 1 from public.profiles where id = auth.uid() and role = 'viewer') then
    raise exception 'Akun viewer hanya bisa melihat data. Hubungi admin untuk mendapat akses mengubah data.'
      using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'logistik', 'distribusi_air', 'donasi', 'pengadaan', 'barang_keluar', 'ambang_stok',
    'alat_kesehatan', 'layanan_kesehatan', 'kegiatan_bersih', 'unit_perlengkapan',
    'pmi_organisasi', 'pmi_pengurus', 'pmi_unit', 'relawan', 'unit_dokumen',
    'pusdiklat_rencana', 'pusdiklat_jadwal', 'pusdiklat_sdm_terlatih',
    'klinik_layanan', 'klinik_kapitasi', 'klinik_pasien_harian', 'klinik_rencana_giat',
    'klinik_aktivitas', 'klinik_jadwal_petugas', 'infografis_bencana'
  ] loop
    if to_regclass('public.' || t) is not null then   -- lewati tabel yang belum ada
      execute format('drop trigger if exists trg_pd_blok_viewer on public.%I', t);
      execute format('create trigger trg_pd_blok_viewer before insert or update or delete on public.%I for each row execute procedure public.pd_blok_viewer()', t);
    end if;
  end loop;
end $$;


-- =====================================================================
--  BAGIAN 3: PERIKSA AKUN (hanya membaca)
--  Jalankan satu per satu, lihat hasilnya di tabel bawah.
-- =====================================================================

-- 3a. Semua admin. Pastikan HANYA orang yang memang Anda kenal.
-- select p.nama_lengkap, u.email, p.role, u.created_at
-- from public.profiles p join auth.users u on u.id = p.id
-- where p.role = 'admin' order by u.created_at;

-- 3b. Semua akun, dari yang terbaru. Cari nama atau email yang tidak dikenal.
-- select p.nama_lengkap, u.email, p.role, u.created_at, u.last_sign_in_at
-- from public.profiles p join auth.users u on u.id = p.id
-- order by u.created_at desc;

-- 3c. Menurunkan akun yang tidak dikenal menjadi viewer (ganti emailnya):
-- update public.profiles set role = 'viewer'
-- where id = (select id from auth.users where email = 'GANTI@EMAIL.COM');

-- 3d. Mengangkat akun menjadi admin lewat SQL (ganti emailnya):
-- update public.profiles set role = 'admin'
-- where id = (select id from auth.users where email = 'GANTI@EMAIL.COM');

-- 3e. Memastikan pengaman terpasang (harus muncul trg_pd_jaga_role, dan
--     trg_pd_blok_viewer di tabel-tabel data jika Bagian 2 dijalankan).
-- select event_object_table as tabel, trigger_name
-- from information_schema.triggers
-- where trigger_name in ('trg_pd_jaga_role', 'trg_pd_blok_viewer')
-- order by 1;
