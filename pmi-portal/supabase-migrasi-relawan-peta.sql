-- =====================================================================
--  PETA SEKOLAH (monitoring pendaftaran relawan per sekolah)
--  Cara pakai: Supabase > SQL Editor > New query > tempel > Run. Aman dijalankan berulang.
--  Jalankan SETELAH supabase-migrasi-relawan-penguatan.sql.
--
--  Isi:
--   1. Tabel relawan_sekolah (nama, koordinat, PMI pemilik). Dikelola admin dan operator PMI itu;
--      operator Provinsi hanya melihat.
--   2. Kode QR dan pendaftar bisa dihubungkan ke sekolah (kolom sekolah_id).
--      Pendaftar lewat QR sekolah otomatis tercatat di sekolah itu.
--   3. Fungsi untuk peta: relawan_peta(), relawan_asal_belum_dipetakan(), relawan_hubungkan_sekolah()
--   4. Daftar pengecualian pengaman operator ditambah relawan_sekolah
--      (kalau tidak, operator tidak bisa membuka peta sekolahnya sendiri).
-- =====================================================================

-- ---------- 1. Pengaman: relawan_sekolah dikecualikan dari penguncian operator ----------
create or replace function public.pd_pasang_pengaman_operator() returns integer
language plpgsql security definer set search_path = public as $$
declare t text; n integer := 0;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename not in ('profiles', 'pmi_organisasi', 'relawan', 'relawan_anggota', 'relawan_qr', 'relawan_sekolah')
  loop
    execute format('drop policy if exists pd_operator_hanya_relawan on public.%I', t);
    execute format('create policy pd_operator_hanya_relawan on public.%I as restrictive for all using (public.pd_role() is distinct from ''operator'') with check (public.pd_role() is distinct from ''operator'')', t);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.pd_pasang_pengaman_operator() from public, anon, authenticated;

create or replace function public.pd_pengaman_tabel_baru() returns event_trigger
language plpgsql security definer set search_path = public as $$
declare r record; nama text;
begin
  for r in select objid, schema_name from pg_event_trigger_ddl_commands()
           where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO') loop
    continue when r.schema_name is distinct from 'public';
    select c.relname into nama from pg_class c where c.oid = r.objid;
    continue when nama is null or nama in ('profiles', 'pmi_organisasi', 'relawan', 'relawan_anggota', 'relawan_qr', 'relawan_sekolah');
    begin
      execute format('drop policy if exists pd_operator_hanya_relawan on public.%I', nama);
      execute format('create policy pd_operator_hanya_relawan on public.%I as restrictive for all using (public.pd_role() is distinct from ''operator'') with check (public.pd_role() is distinct from ''operator'')', nama);
    exception when others then
      null;
    end;
  end loop;
end $$;
revoke all on function public.pd_pengaman_tabel_baru() from public, anon, authenticated;

create or replace function public.pd_cek_pengaman() returns table (tabel text, rls_aktif boolean, pengaman_operator boolean)
language sql stable security definer set search_path = public as $$
  select c.relname::text, c.relrowsecurity,
         exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.policyname = 'pd_operator_hanya_relawan')
         or c.relname in ('profiles', 'pmi_organisasi', 'relawan', 'relawan_anggota', 'relawan_qr', 'relawan_sekolah')
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
    and (auth.uid() is null or public.pd_role() = 'admin')
  order by 1
$$;
revoke all on function public.pd_cek_pengaman() from public, anon;
grant execute on function public.pd_cek_pengaman() to authenticated;

-- ---------- 2. Tabel sekolah ----------
create table if not exists public.relawan_sekolah (
  id uuid primary key default gen_random_uuid(),
  organisasi_id uuid not null references public.pmi_organisasi(id) on delete cascade,
  nama text not null check (char_length(btrim(nama)) between 3 and 150),
  alamat text check (alamat is null or char_length(alamat) <= 300),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  dibuat_oleh uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists relawan_sekolah_unik on public.relawan_sekolah (organisasi_id, lower(btrim(nama)));
create index if not exists relawan_sekolah_org on public.relawan_sekolah (organisasi_id);

-- tabel baru bisa saja sempat dikunci oleh pengaman otomatis; lepaskan karena operator memang perlu mengaksesnya
drop policy if exists pd_operator_hanya_relawan on public.relawan_sekolah;

alter table public.relawan_sekolah enable row level security;
revoke all on public.relawan_sekolah from anon;

drop policy if exists "Lihat sekolah sesuai hak akses" on public.relawan_sekolah;
create policy "Lihat sekolah sesuai hak akses" on public.relawan_sekolah for select
  using (public.pd_lihat_semua() or (public.pd_role() = 'operator' and organisasi_id = public.pd_org()));
drop policy if exists "Tambah sekolah" on public.relawan_sekolah;
create policy "Tambah sekolah" on public.relawan_sekolah for insert with check (public.pd_kelola_org(organisasi_id));
drop policy if exists "Ubah sekolah" on public.relawan_sekolah;
create policy "Ubah sekolah" on public.relawan_sekolah for update
  using (public.pd_kelola_org(organisasi_id)) with check (public.pd_kelola_org(organisasi_id));
drop policy if exists "Hapus sekolah" on public.relawan_sekolah;
create policy "Hapus sekolah" on public.relawan_sekolah for delete using (public.pd_kelola_org(organisasi_id));

-- ---------- 3. Hubungkan QR dan pendaftar ke sekolah ----------
alter table public.relawan_qr add column if not exists sekolah_id uuid references public.relawan_sekolah(id) on delete set null;
alter table public.relawan_anggota add column if not exists sekolah_id uuid references public.relawan_sekolah(id) on delete set null;
create index if not exists relawan_anggota_sekolah on public.relawan_anggota (sekolah_id);

-- sekolah pada kode QR harus milik PMI yang sama dengan kode QR itu
create or replace function public.pd_cek_sekolah_qr() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.sekolah_id is not null and not exists (
    select 1 from public.relawan_sekolah s where s.id = new.sekolah_id and s.organisasi_id = new.organisasi_id
  ) then
    raise exception 'Sekolah tidak termasuk PMI ini';
  end if;
  return new;
end $$;
drop trigger if exists trg_pd_cek_sekolah_qr on public.relawan_qr;
create trigger trg_pd_cek_sekolah_qr before insert or update of sekolah_id, organisasi_id on public.relawan_qr
  for each row execute function public.pd_cek_sekolah_qr();

-- ---------- 4. Pendaftaran publik: pendaftar ikut tercatat di sekolah milik kode QR ----------
create or replace function public.info_pendaftaran(p_slug text, p_kode text) returns json
language plpgsql stable security definer set search_path = public as $$
declare o record; q record; n int;
begin
  select id, nama, slug into o from public.pmi_organisasi where slug = p_slug;
  if o.id is null then
    return json_build_object('ok', false, 'pesan', 'Alamat pendaftaran tidak dikenal. Minta kode QR yang benar ke pengurus PMI.');
  end if;
  select * into q from public.relawan_qr where kode = coalesce(p_kode, '') and organisasi_id = o.id;
  if q.id is null then
    return json_build_object('ok', false, 'nama', o.nama, 'pesan', 'Kode QR ini tidak dikenal atau sudah diganti. Minta kode QR terbaru ke pengurus PMI.');
  end if;
  if not q.aktif then
    return json_build_object('ok', false, 'nama', o.nama, 'pesan', 'Pendaftaran lewat kode QR ini sedang ditutup. Hubungi pengurus PMI.');
  end if;
  if q.berlaku_sampai is not null and q.berlaku_sampai < current_date then
    return json_build_object('ok', false, 'nama', o.nama, 'pesan', 'Masa berlaku kode QR ini sudah habis. Minta kode QR terbaru ke pengurus PMI.');
  end if;
  if q.kuota is not null then
    select count(*) into n from public.relawan_anggota where qr_id = q.id;
    if n >= q.kuota then
      return json_build_object('ok', false, 'nama', o.nama, 'pesan', 'Kuota pendaftaran lewat kode QR ini sudah penuh. Hubungi pengurus PMI.');
    end if;
  end if;
  return json_build_object('ok', true, 'nama', o.nama, 'slug', o.slug, 'jenis', q.jenis, 'asal', coalesce((select s.nama from public.relawan_sekolah s where s.id = q.sekolah_id), q.asal));
end $$;

create or replace function public.daftar_relawan(
  p_slug text, p_kode text, p_jenis text, p_nama text, p_jk text, p_tgl date, p_asal text, p_kelas text,
  p_alamat text, p_hp text, p_email text, p_gol text, p_darurat_nama text, p_darurat_hp text,
  p_setuju boolean, p_wali_setuju boolean default false, p_website text default ''
) returns json
language plpgsql security definer set search_path = public as $$
declare
  o record; q record; v_jenis text; v_asal text; v_hp text; v_nama text; v_id uuid; v_n int;
  v_anak boolean := false; v_wnama text; v_whp text;
begin
  -- jebakan untuk bot: kolom "website" tersembunyi harus kosong
  if coalesce(p_website, '') <> '' then return json_build_object('ok', true); end if;

  select id, nama into o from public.pmi_organisasi where slug = p_slug;
  if o.id is null then
    return json_build_object('ok', false, 'pesan', 'Alamat pendaftaran tidak dikenal. Minta kode QR yang benar ke pengurus PMI.');
  end if;

  -- kode QR harus ada, aktif, belum kedaluwarsa, dan belum melewati kuota
  select * into q from public.relawan_qr where kode = coalesce(p_kode, '') and organisasi_id = o.id;
  if q.id is null then
    return json_build_object('ok', false, 'pesan', 'Kode QR ini tidak dikenal atau sudah diganti. Minta kode QR terbaru ke pengurus PMI.');
  end if;
  if not q.aktif then
    return json_build_object('ok', false, 'pesan', 'Pendaftaran lewat kode QR ini sedang ditutup. Hubungi pengurus PMI.');
  end if;
  if q.berlaku_sampai is not null and q.berlaku_sampai < current_date then
    return json_build_object('ok', false, 'pesan', 'Masa berlaku kode QR ini sudah habis. Minta kode QR terbaru ke pengurus PMI.');
  end if;
  if q.kuota is not null then
    select count(*) into v_n from public.relawan_anggota where qr_id = q.id;
    if v_n >= q.kuota then
      return json_build_object('ok', false, 'pesan', 'Kuota pendaftaran lewat kode QR ini sudah penuh. Hubungi pengurus PMI.');
    end if;
  end if;

  -- pembatas banjir pendaftaran: maks 20 per menit per kode QR dan 60 per menit per PMI
  select count(*) into v_n from public.relawan_anggota where qr_id = q.id and created_at > now() - interval '1 minute';
  if v_n >= 20 then
    return json_build_object('ok', false, 'pesan', 'Terlalu banyak pendaftaran sekaligus. Coba lagi sebentar lagi.');
  end if;
  select count(*) into v_n from public.relawan_anggota where organisasi_id = o.id and created_at > now() - interval '1 minute';
  if v_n >= 60 then
    return json_build_object('ok', false, 'pesan', 'Terlalu banyak pendaftaran sekaligus. Coba lagi sebentar lagi.');
  end if;

  -- jenis dan asal mengikuti kode QR bila kode itu sudah menentukannya
  v_jenis := coalesce(q.jenis, nullif(btrim(coalesce(p_jenis, '')), ''));
  if v_jenis is null or v_jenis not in ('pmr_mula', 'pmr_madya', 'pmr_wira', 'ksr', 'tsr', 'dds') then
    return json_build_object('ok', false, 'pesan', 'Pilih jenis keanggotaan.');
  end if;
  v_asal := coalesce((select s.nama from public.relawan_sekolah s where s.id = q.sekolah_id), nullif(btrim(coalesce(q.asal, '')), ''), nullif(btrim(coalesce(p_asal, '')), ''));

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

  -- pendaftar di bawah 18 tahun: data dan persetujuan orang tua/wali wajib
  if p_tgl is not null then
    v_anak := extract(year from age(current_date, p_tgl))::int < 18;
  elsif v_jenis like 'pmr%' then
    return json_build_object('ok', false, 'pesan', 'Tanggal lahir wajib diisi untuk pendaftar PMR.');
  end if;
  v_wnama := btrim(coalesce(p_darurat_nama, ''));
  v_whp := regexp_replace(coalesce(p_darurat_hp, ''), '[^0-9+]', '', 'g');
  if v_anak then
    if char_length(v_wnama) < 3 then
      return json_build_object('ok', false, 'pesan', 'Pendaftar di bawah 18 tahun wajib mengisi nama orang tua / wali.');
    end if;
    if char_length(v_whp) < 9 or char_length(v_whp) > 16 then
      return json_build_object('ok', false, 'pesan', 'Nomor HP orang tua / wali wajib diisi dengan benar.');
    end if;
    if v_whp = v_hp then
      return json_build_object('ok', false, 'pesan', 'Nomor HP orang tua / wali harus berbeda dari nomor HP pendaftar.');
    end if;
    if not coalesce(p_wali_setuju, false) then
      return json_build_object('ok', false, 'pesan', 'Centang pernyataan bahwa orang tua / wali sudah mengetahui dan menyetujui pendaftaran ini.');
    end if;
  end if;

  insert into public.relawan_anggota (organisasi_id, jenis, status, nama_lengkap, jenis_kelamin, tanggal_lahir, asal, kelas,
      alamat, no_hp, email, gol_darah, kontak_darurat_nama, kontak_darurat_hp, sumber, qr_id, persetujuan_wali, setuju_at, sekolah_id)
  values (o.id, v_jenis, 'menunggu', v_nama, nullif(p_jk, ''), p_tgl, left(v_asal, 150), left(nullif(btrim(coalesce(p_kelas, '')), ''), 40),
      left(nullif(btrim(coalesce(p_alamat, '')), ''), 300), v_hp, left(nullif(btrim(coalesce(p_email, '')), ''), 120), nullif(p_gol, ''),
      left(nullif(v_wnama, ''), 100), left(nullif(v_whp, ''), 16), 'qr', q.id, (v_anak and coalesce(p_wali_setuju, false)), now(), q.sekolah_id)
  on conflict (organisasi_id, lower(nama_lengkap), no_hp) do nothing
  returning id into v_id;

  if v_id is null then
    return json_build_object('ok', false, 'pesan', 'Anda sudah terdaftar sebelumnya. Tunggu verifikasi dari pengurus PMI.');
  end if;
  return json_build_object('ok', true, 'id', v_id);
exception when others then
  return json_build_object('ok', false, 'pesan', 'Pendaftaran gagal. Silakan coba lagi.');
end $$;


revoke all on function public.daftar_relawan(text, text, text, text, text, date, text, text, text, text, text, text, text, text, boolean, boolean, text) from public;
grant execute on function public.daftar_relawan(text, text, text, text, text, date, text, text, text, text, text, text, text, text, boolean, boolean, text) to anon, authenticated;
revoke all on function public.info_pendaftaran(text, text) from public;
grant execute on function public.info_pendaftaran(text, text) to anon, authenticated;

-- ---------- 5. Fungsi untuk halaman Peta Sekolah (mengikuti hak akses pemanggil lewat RLS) ----------
-- Satu baris per sekolah beserta jumlah pendaftarnya
create or replace function public.relawan_peta()
returns table (id uuid, organisasi_id uuid, organisasi text, nama text, alamat text, lat double precision, lng double precision,
               total bigint, menunggu bigint, aktif bigint, pmr bigint, ksr bigint, tsr bigint, dds bigint)
language sql stable security invoker set search_path = public as $$
  select s.id, s.organisasi_id, o.nama, s.nama, s.alamat, s.lat, s.lng,
         count(a.id),
         count(a.id) filter (where a.status = 'menunggu'),
         count(a.id) filter (where a.status = 'aktif'),
         count(a.id) filter (where a.jenis like 'pmr%'),
         count(a.id) filter (where a.jenis = 'ksr'),
         count(a.id) filter (where a.jenis = 'tsr'),
         count(a.id) filter (where a.jenis = 'dds')
  from public.relawan_sekolah s
  join public.pmi_organisasi o on o.id = s.organisasi_id
  left join public.relawan_anggota a on a.sekolah_id = s.id
  group by s.id, o.nama
  order by 8 desc, s.nama
$$;
revoke all on function public.relawan_peta() from public, anon;
grant execute on function public.relawan_peta() to authenticated;

-- Nama sekolah yang diisi pendaftar tetapi belum punya titik di peta
create or replace function public.relawan_asal_belum_dipetakan()
returns table (organisasi_id uuid, organisasi text, asal text, jumlah bigint)
language sql stable security invoker set search_path = public as $$
  select a.organisasi_id, o.nama, btrim(a.asal), count(*)
  from public.relawan_anggota a join public.pmi_organisasi o on o.id = a.organisasi_id
  where a.sekolah_id is null and btrim(coalesce(a.asal, '')) <> ''
  group by a.organisasi_id, o.nama, btrim(a.asal)
  order by 4 desc, 3
  limit 100
$$;
revoke all on function public.relawan_asal_belum_dipetakan() from public, anon;
grant execute on function public.relawan_asal_belum_dipetakan() to authenticated;

-- Hubungkan pendaftar lama ke sekolah bila nama sekolahnya sama persis (tanpa memperhatikan huruf besar/kecil)
create or replace function public.relawan_hubungkan_sekolah() returns integer
language plpgsql security invoker set search_path = public as $$
declare n integer;
begin
  with u as (
    update public.relawan_anggota a set sekolah_id = s.id
    from public.relawan_sekolah s
    where a.sekolah_id is null and a.organisasi_id = s.organisasi_id
      and lower(btrim(coalesce(a.asal, ''))) = lower(btrim(s.nama))
    returning 1
  ) select count(*) into n from u;
  return n;
end $$;
revoke all on function public.relawan_hubungkan_sekolah() from public, anon;
grant execute on function public.relawan_hubungkan_sekolah() to authenticated;

-- pasang ulang pengaman operator (relawan_sekolah sudah dikecualikan)
select public.pd_pasang_pengaman_operator();

-- =====================================================================
--  SESUDAH MENJALANKAN FILE INI
--  - Buka Relawan > Peta Sekolah, tandai titik sekolah, lalu buat kode QR per sekolah.
--  - Pendaftar yang sudah masuk sebelumnya akan terhubung otomatis bila nama sekolahnya
--    sama persis dengan nama titik yang ditandai.
-- =====================================================================
