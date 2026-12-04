-- =====================================================================
--  PENGUATAN PENDAFTARAN RELAWAN
--  Cara pakai: Supabase > SQL Editor > New query > tempel > Run.
--  Aman dijalankan berulang kali. Jalankan SETELAH supabase-migrasi-relawan-pendaftaran.sql
--  dan JALANKAN SEBELUM kode aplikasi baru (branch relawan-penguatan) di-deploy.
--
--  Isi:
--   1. Operator kota/kabupaten dan operator Provinsi boleh menambah operator
--      (operator kota hanya untuk PMI-nya sendiri, operator Provinsi untuk semua PMI)
--   2. Kode QR bisa dimatikan / diberi masa berlaku / diberi kuota (tabel relawan_qr)
--      Tautan lama tanpa kode QR tidak lagi bisa dipakai mendaftar.
--   3. Pendaftar di bawah 18 tahun: nama + HP orang tua/wali dan pernyataan persetujuan WAJIB
--   4. Pengaman operator otomatis untuk tabel baru + fungsi pemeriksa (pd_cek_pengaman)
--   5. Fungsi bantu untuk daftar operator, rekap per PMI, dan daftar kode QR
-- =====================================================================

-- ---------- 0. Fungsi bantu hak akses ----------
-- true bila yang login adalah operator PMI Provinsi
create or replace function public.pd_operator_prov() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select p.role = 'operator' and o.jenis = 'provinsi'
    from public.profiles p left join public.pmi_organisasi o on o.id = p.organisasi_id
    where p.id = auth.uid()
  ), false)
$$;

-- true untuk admin, operator PMI tersebut, dan operator Provinsi (semua PMI)
create or replace function public.pd_akses_pmi(org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.pd_kelola_org(org) or public.pd_operator_prov()
$$;

-- ---------- 1. Kode QR yang bisa dikelola ----------
create table if not exists public.relawan_qr (
  id uuid primary key default gen_random_uuid(),
  organisasi_id uuid not null references public.pmi_organisasi(id) on delete cascade,
  kode text not null unique default left(replace(gen_random_uuid()::text, '-', ''), 16),
  jenis text check (jenis is null or jenis in ('pmr_mula', 'pmr_madya', 'pmr_wira', 'ksr', 'tsr', 'dds')),
  asal text,                                   -- nama sekolah / instansi (bila diisi, terkunci di formulir)
  aktif boolean not null default true,
  berlaku_sampai date,                         -- kosong = tanpa batas waktu
  kuota int check (kuota is null or kuota > 0),-- kosong = tanpa batas jumlah
  dibuat_oleh uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  dimatikan_at timestamptz
);
create index if not exists relawan_qr_org on public.relawan_qr (organisasi_id, created_at desc);

alter table public.relawan_qr enable row level security;
revoke all on public.relawan_qr from anon;

drop policy if exists "Lihat kode QR sesuai hak akses" on public.relawan_qr;
create policy "Lihat kode QR sesuai hak akses" on public.relawan_qr for select
  using (public.pd_lihat_semua() or (public.pd_role() = 'operator' and organisasi_id = public.pd_org()));
drop policy if exists "Buat kode QR" on public.relawan_qr;
create policy "Buat kode QR" on public.relawan_qr for insert with check (public.pd_akses_pmi(organisasi_id));
drop policy if exists "Ubah kode QR" on public.relawan_qr;
create policy "Ubah kode QR" on public.relawan_qr for update
  using (public.pd_akses_pmi(organisasi_id)) with check (public.pd_akses_pmi(organisasi_id));
drop policy if exists "Hapus kode QR" on public.relawan_qr;
create policy "Hapus kode QR" on public.relawan_qr for delete using (public.pd_akses_pmi(organisasi_id));

-- ---------- 2. Kolom baru pada relawan_anggota ----------
alter table public.relawan_anggota add column if not exists qr_id uuid references public.relawan_qr(id) on delete set null;
alter table public.relawan_anggota add column if not exists persetujuan_wali boolean not null default false;
alter table public.relawan_anggota add column if not exists setuju_at timestamptz;
create index if not exists relawan_anggota_qr on public.relawan_anggota (qr_id);
create index if not exists relawan_anggota_dibuat on public.relawan_anggota (created_at desc);

-- ---------- 3. Pendaftaran publik: wajib kode QR aktif + aturan di bawah 18 tahun ----------
-- Fungsi lama (tanpa kode QR) dihapus supaya tidak ada jalan pintas.
drop function if exists public.daftar_relawan(text, text, text, text, date, text, text, text, text, text, text, text, text, boolean, text);
drop function if exists public.info_pendaftaran(text);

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
  return json_build_object('ok', true, 'nama', o.nama, 'slug', o.slug, 'jenis', q.jenis, 'asal', q.asal);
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
  v_asal := coalesce(nullif(btrim(coalesce(q.asal, '')), ''), nullif(btrim(coalesce(p_asal, '')), ''));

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
      alamat, no_hp, email, gol_darah, kontak_darurat_nama, kontak_darurat_hp, sumber, qr_id, persetujuan_wali, setuju_at)
  values (o.id, v_jenis, 'menunggu', v_nama, nullif(p_jk, ''), p_tgl, left(v_asal, 150), left(nullif(btrim(coalesce(p_kelas, '')), ''), 40),
      left(nullif(btrim(coalesce(p_alamat, '')), ''), 300), v_hp, left(nullif(btrim(coalesce(p_email, '')), ''), 120), nullif(p_gol, ''),
      left(nullif(v_wnama, ''), 100), left(nullif(v_whp, ''), 16), 'qr', q.id, (v_anak and coalesce(p_wali_setuju, false)), now())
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

-- ---------- 4. Pengaman operator untuk tabel (termasuk tabel BARU) ----------
-- Kebijakan "restrictive": operator tidak bisa membaca/mengubah tabel selain profil, organisasi, dan relawan.
create or replace function public.pd_pasang_pengaman_operator() returns integer
language plpgsql security definer set search_path = public as $$
declare t text; n integer := 0;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename not in ('profiles', 'pmi_organisasi', 'relawan', 'relawan_anggota', 'relawan_qr')
  loop
    execute format('drop policy if exists pd_operator_hanya_relawan on public.%I', t);
    execute format('create policy pd_operator_hanya_relawan on public.%I as restrictive for all using (public.pd_role() is distinct from ''operator'') with check (public.pd_role() is distinct from ''operator'')', t);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.pd_pasang_pengaman_operator() from public, anon, authenticated;

-- Tabel yang dibuat SETELAH ini otomatis dipasangi pengaman yang sama (aktif begitu RLS tabel itu dinyalakan)
create or replace function public.pd_pengaman_tabel_baru() returns event_trigger
language plpgsql security definer set search_path = public as $$
declare r record; nama text;
begin
  for r in select objid, schema_name from pg_event_trigger_ddl_commands()
           where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO') loop
    continue when r.schema_name is distinct from 'public';
    select c.relname into nama from pg_class c where c.oid = r.objid;
    continue when nama is null or nama in ('profiles', 'pmi_organisasi', 'relawan', 'relawan_anggota', 'relawan_qr');
    begin
      execute format('drop policy if exists pd_operator_hanya_relawan on public.%I', nama);
      execute format('create policy pd_operator_hanya_relawan on public.%I as restrictive for all using (public.pd_role() is distinct from ''operator'') with check (public.pd_role() is distinct from ''operator'')', nama);
    exception when others then
      null;
    end;
  end loop;
end $$;
revoke all on function public.pd_pengaman_tabel_baru() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_event_trigger where evtname = 'pd_pengaman_tabel_baru') then
    drop event trigger pd_pengaman_tabel_baru;
  end if;
  create event trigger pd_pengaman_tabel_baru on ddl_command_end
    when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
    execute function public.pd_pengaman_tabel_baru();
exception when others then
  raise notice 'Pengaman otomatis untuk tabel baru TIDAK terpasang (%). Jalankan "select public.pd_pasang_pengaman_operator();" setiap kali menambah tabel.', sqlerrm;
end $$;

-- pasang sekarang untuk semua tabel yang sudah ada (termasuk yang dibuat sejak migrasi relawan)
select public.pd_pasang_pengaman_operator();

-- Pemeriksa: tabel mana yang RLS-nya belum nyala atau belum punya pengaman operator.
-- Jalankan:  select * from public.pd_cek_pengaman() where not rls_aktif or not pengaman_operator;
create or replace function public.pd_cek_pengaman() returns table (tabel text, rls_aktif boolean, pengaman_operator boolean)
language sql stable security definer set search_path = public as $$
  select c.relname::text, c.relrowsecurity,
         exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.policyname = 'pd_operator_hanya_relawan')
         or c.relname in ('profiles', 'pmi_organisasi', 'relawan', 'relawan_anggota', 'relawan_qr')
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
    and (auth.uid() is null or public.pd_role() = 'admin')
  order by 1
$$;
revoke all on function public.pd_cek_pengaman() from public, anon;
grant execute on function public.pd_cek_pengaman() to authenticated;

-- ---------- 5. Fungsi bantu untuk halaman aplikasi ----------
-- Daftar operator yang boleh dilihat: admin/operator Provinsi = semua, operator kota = PMI-nya saja
create or replace function public.pd_daftar_operator()
returns table (id uuid, nama_lengkap text, organisasi_id uuid, last_seen timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.nama_lengkap, p.organisasi_id, p.last_seen
  from public.profiles p
  where p.role = 'operator'
    and (public.pd_lihat_semua() or (public.pd_role() = 'operator' and p.organisasi_id = public.pd_org()))
  order by p.nama_lengkap
$$;
revoke all on function public.pd_daftar_operator() from public, anon;
grant execute on function public.pd_daftar_operator() to authenticated;

-- Rekap per PMI (mengikuti hak akses pemanggil karena memakai RLS tabel relawan_anggota)
create or replace function public.relawan_rekap()
returns table (organisasi_id uuid, nama text, total bigint, menunggu bigint, aktif bigint, lain bigint, pmr bigint, ksr bigint, tsr bigint, dds bigint)
language sql stable security invoker set search_path = public as $$
  select a.organisasi_id, o.nama, count(*),
         count(*) filter (where a.status = 'menunggu'),
         count(*) filter (where a.status = 'aktif'),
         count(*) filter (where a.status in ('ditolak', 'nonaktif')),
         count(*) filter (where a.jenis like 'pmr%'),
         count(*) filter (where a.jenis = 'ksr'),
         count(*) filter (where a.jenis = 'tsr'),
         count(*) filter (where a.jenis = 'dds')
  from public.relawan_anggota a join public.pmi_organisasi o on o.id = a.organisasi_id
  group by a.organisasi_id, o.nama
  order by 3 desc
$$;
revoke all on function public.relawan_rekap() from public, anon;
grant execute on function public.relawan_rekap() to authenticated;

-- Daftar kode QR beserta jumlah pendaftarnya (mengikuti hak akses pemanggil)
create or replace function public.relawan_qr_daftar()
returns table (id uuid, organisasi_id uuid, kode text, jenis text, asal text, aktif boolean, berlaku_sampai date, kuota int, created_at timestamptz, jumlah bigint)
language sql stable security invoker set search_path = public as $$
  select q.id, q.organisasi_id, q.kode, q.jenis, q.asal, q.aktif, q.berlaku_sampai, q.kuota, q.created_at,
         (select count(*) from public.relawan_anggota a where a.qr_id = q.id)
  from public.relawan_qr q
  order by q.created_at desc
$$;
revoke all on function public.relawan_qr_daftar() from public, anon;
grant execute on function public.relawan_qr_daftar() to authenticated;

-- =====================================================================
--  SESUDAH MENJALANKAN FILE INI
--  - Deploy kode aplikasi terbaru (merge Pull Request "relawan-penguatan").
--  - Kode QR lama (tautan tanpa "?k=") tidak berlaku lagi. Buat kode baru di Relawan > Pendaftaran QR.
--  - Periksa pengaman:  select * from public.pd_cek_pengaman() where not rls_aktif or not pengaman_operator;
-- =====================================================================
