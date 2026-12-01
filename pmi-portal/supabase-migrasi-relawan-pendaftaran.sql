-- =====================================================================
--  PENDAFTARAN RELAWAN LEWAT QR + OPERATOR PER PMI KAB/KOTA
--  Cara pakai: Supabase > SQL Editor > New query > tempel > Run.
--  Aman dijalankan berulang kali. Jalankan SETELAH supabase-migrasi-organisasi.sql.
--
--  Isi:
--   1. Peran baru "operator" + kolom profiles.organisasi_id (PMI mana yang dipegang operator)
--   2. Pengaman: akun biasa tidak boleh mengubah role / organisasinya sendiri
--   3. Tabel relawan_anggota (data relawan per orang, mis. siswa PMR yang mendaftar lewat QR)
--   4. Hak akses: operator PMI Kota Padang hanya melihat/mengelola relawan PMI-nya sendiri,
--      admin dan operator Provinsi dapat memantau semua
--   5. Fungsi pendaftaran publik (tanpa login) yang dipakai halaman QR
-- =====================================================================

-- ---------- 1. Peran & organisasi pada profil ----------
alter table public.profiles
  add column if not exists organisasi_id uuid references public.pmi_organisasi(id) on delete set null;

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

-- ---------- 2. Pengaman profil (sama dengan keamanan-portal-data.sql) ----------
-- Hanya admin yang boleh mengubah role dan organisasi_id. Akun biasa yang mencoba
-- mengubahnya sendiri akan diabaikan. Perintah dari SQL Editor tetap boleh.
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

drop policy if exists "User bisa update profil sendiri" on public.profiles;
create policy "User bisa update profil sendiri" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "Admin bisa update profil" on public.profiles;
create policy "Admin bisa update profil" on public.profiles
  for update
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

-- ---------- fungsi bantu (dipakai kebijakan akses) ----------
create or replace function public.pd_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.pd_org() returns uuid
language sql stable security definer set search_path = public as $$
  select organisasi_id from public.profiles where id = auth.uid()
$$;

-- true untuk admin dan untuk operator PMI Provinsi (boleh memantau semua PMI)
create or replace function public.pd_lihat_semua() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select p.role = 'admin' or (p.role = 'operator' and o.jenis = 'provinsi')
    from public.profiles p left join public.pmi_organisasi o on o.id = p.organisasi_id
    where p.id = auth.uid()
  ), false)
$$;

-- true untuk admin, atau operator yang memegang organisasi tersebut
create or replace function public.pd_kelola_org(org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select p.role = 'admin' or (p.role = 'operator' and p.organisasi_id is not null and p.organisasi_id = org)
    from public.profiles p where p.id = auth.uid()
  ), false)
$$;

-- ---------- 3. Tabel relawan per orang ----------
create table if not exists public.relawan_anggota (
  id uuid primary key default gen_random_uuid(),
  organisasi_id uuid not null references public.pmi_organisasi(id) on delete cascade,
  jenis text not null check (jenis in ('pmr_mula', 'pmr_madya', 'pmr_wira', 'ksr', 'tsr', 'dds')),
  status text not null default 'menunggu' check (status in ('menunggu', 'aktif', 'ditolak', 'nonaktif')),
  nama_lengkap text not null,
  jenis_kelamin text check (jenis_kelamin in ('L', 'P')),
  tanggal_lahir date,
  asal text,                       -- sekolah / instansi
  kelas text,
  alamat text,
  no_hp text not null,
  email text,
  gol_darah text check (gol_darah in ('A', 'B', 'AB', 'O')),
  kontak_darurat_nama text,
  kontak_darurat_hp text,
  sumber text not null default 'qr' check (sumber in ('qr', 'manual')),
  catatan text,
  created_at timestamptz not null default now(),
  diverifikasi_oleh uuid references public.profiles(id) on delete set null,
  diverifikasi_at timestamptz
);
create unique index if not exists relawan_anggota_unik on public.relawan_anggota (organisasi_id, lower(nama_lengkap), no_hp);
create index if not exists relawan_anggota_org_status on public.relawan_anggota (organisasi_id, status);
create index if not exists relawan_anggota_jenis on public.relawan_anggota (jenis);

alter table public.relawan_anggota enable row level security;
revoke all on public.relawan_anggota from anon;

drop policy if exists "Lihat relawan sesuai hak akses" on public.relawan_anggota;
create policy "Lihat relawan sesuai hak akses" on public.relawan_anggota for select
  using (public.pd_lihat_semua() or (public.pd_role() = 'operator' and organisasi_id = public.pd_org()));

drop policy if exists "Kelola relawan PMI sendiri (tambah)" on public.relawan_anggota;
create policy "Kelola relawan PMI sendiri (tambah)" on public.relawan_anggota for insert
  with check (public.pd_kelola_org(organisasi_id));

drop policy if exists "Kelola relawan PMI sendiri (ubah)" on public.relawan_anggota;
create policy "Kelola relawan PMI sendiri (ubah)" on public.relawan_anggota for update
  using (public.pd_kelola_org(organisasi_id)) with check (public.pd_kelola_org(organisasi_id));

drop policy if exists "Kelola relawan PMI sendiri (hapus)" on public.relawan_anggota;
create policy "Kelola relawan PMI sendiri (hapus)" on public.relawan_anggota for delete
  using (public.pd_kelola_org(organisasi_id));

-- ---------- 4. Operator hanya mengakses bagian Relawan ----------
-- Kebijakan "restrictive" bekerja sebagai syarat tambahan: operator tidak bisa membaca atau
-- mengubah tabel data lain (logistik, donasi, dst). Yang dikecualikan: profil, organisasi, dan relawan.
do $$
declare t text;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public' and rowsecurity
      and tablename not in ('profiles', 'pmi_organisasi', 'relawan', 'relawan_anggota')
  loop
    execute format('drop policy if exists pd_operator_hanya_relawan on public.%I', t);
    execute format('create policy pd_operator_hanya_relawan on public.%I as restrictive for all using (public.pd_role() is distinct from ''operator'') with check (public.pd_role() is distinct from ''operator'')', t);
  end loop;
end $$;

-- Operator hanya melihat profilnya sendiri (tidak melihat daftar akun lain)
drop policy if exists pd_operator_profil_sendiri on public.profiles;
create policy pd_operator_profil_sendiri on public.profiles as restrictive for select
  using (public.pd_role() is distinct from 'operator' or id = auth.uid());

-- Jumlah relawan (tabel relawan lama) hanya boleh dibaca operator, tidak diubah
-- (kebijakan ubah/tambah/hapus di sana sudah khusus admin).

-- ---------- 5. Pendaftaran publik lewat QR (tanpa login) ----------
create or replace function public.info_pendaftaran(p_slug text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('nama', nama, 'slug', slug, 'jenis', jenis)
  from public.pmi_organisasi where slug = p_slug
$$;

create or replace function public.daftar_relawan(
  p_slug text, p_jenis text, p_nama text, p_jk text, p_tgl date, p_asal text, p_kelas text,
  p_alamat text, p_hp text, p_email text, p_gol text, p_darurat_nama text, p_darurat_hp text,
  p_setuju boolean, p_website text default ''
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid; v_hp text; v_id uuid; v_nama text;
begin
  -- jebakan untuk bot: kolom "website" tersembunyi harus kosong
  if coalesce(p_website, '') <> '' then return json_build_object('ok', true); end if;

  select id into v_org from public.pmi_organisasi where slug = p_slug;
  if v_org is null then return json_build_object('ok', false, 'pesan', 'Alamat pendaftaran tidak dikenal. Minta kode QR yang benar ke pengurus PMI.'); end if;
  if p_jenis is null or p_jenis not in ('pmr_mula', 'pmr_madya', 'pmr_wira', 'ksr', 'tsr', 'dds') then
    return json_build_object('ok', false, 'pesan', 'Pilih jenis keanggotaan.');
  end if;
  if not coalesce(p_setuju, false) then
    return json_build_object('ok', false, 'pesan', 'Centang persetujuan penggunaan data terlebih dahulu.');
  end if;

  v_nama := btrim(coalesce(p_nama, ''));
  if char_length(v_nama) < 3 or char_length(v_nama) > 100 then
    return json_build_object('ok', false, 'pesan', 'Nama lengkap harus 3 sampai 100 huruf.');
  end if;
  v_hp := regexp_replace(coalesce(p_hp, ''), '[^0-9+]', '', 'g');
  if char_length(v_hp) < 9 or char_length(v_hp) > 16 then
    return json_build_object('ok', false, 'pesan', 'Nomor HP/WhatsApp tidak valid.');
  end if;
  if p_tgl is not null and (p_tgl > current_date or p_tgl < current_date - interval '100 years') then
    return json_build_object('ok', false, 'pesan', 'Tanggal lahir tidak valid.');
  end if;
  if p_jk is not null and p_jk not in ('L', 'P') then
    return json_build_object('ok', false, 'pesan', 'Jenis kelamin tidak valid.');
  end if;
  if coalesce(p_gol, '') not in ('', 'A', 'B', 'AB', 'O') then
    return json_build_object('ok', false, 'pesan', 'Golongan darah tidak valid.');
  end if;

  -- pembatas banjir pendaftaran: maksimal 60 per menit untuk satu PMI
  if (select count(*) from public.relawan_anggota where organisasi_id = v_org and created_at > now() - interval '1 minute') >= 60 then
    return json_build_object('ok', false, 'pesan', 'Terlalu banyak pendaftaran sekaligus. Coba lagi sebentar lagi.');
  end if;

  insert into public.relawan_anggota (organisasi_id, jenis, status, nama_lengkap, jenis_kelamin, tanggal_lahir, asal, kelas,
      alamat, no_hp, email, gol_darah, kontak_darurat_nama, kontak_darurat_hp, sumber)
  values (v_org, p_jenis, 'menunggu', v_nama, nullif(p_jk, ''), p_tgl, left(nullif(btrim(coalesce(p_asal, '')), ''), 150), left(nullif(btrim(coalesce(p_kelas, '')), ''), 40),
      left(nullif(btrim(coalesce(p_alamat, '')), ''), 300), v_hp, left(nullif(btrim(coalesce(p_email, '')), ''), 120), nullif(p_gol, ''),
      left(nullif(btrim(coalesce(p_darurat_nama, '')), ''), 100), left(nullif(regexp_replace(coalesce(p_darurat_hp, ''), '[^0-9+]', '', 'g'), ''), 16), 'qr')
  on conflict (organisasi_id, lower(nama_lengkap), no_hp) do nothing
  returning id into v_id;

  if v_id is null then
    return json_build_object('ok', false, 'pesan', 'Anda sudah terdaftar sebelumnya. Tunggu verifikasi dari pengurus PMI.');
  end if;
  return json_build_object('ok', true, 'id', v_id);
exception when others then
  return json_build_object('ok', false, 'pesan', 'Pendaftaran gagal. Silakan coba lagi.');
end $$;

revoke all on function public.daftar_relawan(text, text, text, text, date, text, text, text, text, text, text, text, text, boolean, text) from public;
grant execute on function public.daftar_relawan(text, text, text, text, date, text, text, text, text, text, text, text, text, boolean, text) to anon, authenticated;
revoke all on function public.info_pendaftaran(text) from public;
grant execute on function public.info_pendaftaran(text) to anon, authenticated;

-- =====================================================================
--  SESUDAH MENJALANKAN FILE INI
--  - Angkat operator: di aplikasi buka Relawan > Operator, atau lewat SQL:
--      update public.profiles set role = 'operator',
--        organisasi_id = (select id from public.pmi_organisasi where slug = 'padang')
--      where id = (select id from auth.users where email = 'EMAIL@OPERATOR.COM');
--    slug PMI Provinsi: 'provinsi'. Slug kota/kabupaten ada di tabel pmi_organisasi.
-- =====================================================================
