-- =====================================================================
--  RIWAYAT PELATIHAN RELAWAN
--  Cara pakai: Supabase > SQL Editor > New query > tempel > Run. Aman dijalankan berulang.
--  Jalankan SETELAH supabase-migrasi-pilih-sekolah.sql.
--
--  Menambahkan: di formulir pendaftaran, pendaftar bisa mengisi riwayat pelatihan yang
--  pernah diikuti (boleh lebih dari satu): nama pelatihan, pelaksana, jenis pelatihan,
--  tahun, dan apakah punya sertifikat (ya/tidak saja, tanpa unggah berkas).
-- =====================================================================

-- ---------- 1. Tabel riwayat pelatihan ----------
create table if not exists public.relawan_pelatihan (
  id uuid primary key default gen_random_uuid(),
  anggota_id uuid not null references public.relawan_anggota(id) on delete cascade,
  nama text not null,
  pelaksana text,              -- siapa yang menyelenggarakan pelatihan
  jenis text,                  -- jenis/kategori pelatihan
  tahun int check (tahun is null or (tahun between 1980 and 2100)),
  sertifikat boolean not null default false,  -- ya/tidak saja, tanpa berkas
  created_at timestamptz not null default now()
);
create index if not exists relawan_pelatihan_anggota on public.relawan_pelatihan (anggota_id);

alter table public.relawan_pelatihan enable row level security;
revoke all on public.relawan_pelatihan from anon;

-- Tabel baru ini otomatis kena kebijakan "operator hanya tabel relawan" (pd_pengaman_tabel_baru),
-- tapi pelatihan termasuk data relawan sehingga operator PMI tetap harus bisa mengaksesnya:
drop policy if exists pd_operator_hanya_relawan on public.relawan_pelatihan;

drop policy if exists "Lihat pelatihan sesuai hak akses anggota" on public.relawan_pelatihan;
create policy "Lihat pelatihan sesuai hak akses anggota" on public.relawan_pelatihan for select
  using (exists (
    select 1 from public.relawan_anggota a where a.id = anggota_id
    and (public.pd_lihat_semua() or (public.pd_role() = 'operator' and a.organisasi_id = public.pd_org()))
  ));

drop policy if exists "Kelola pelatihan sesuai hak akses anggota" on public.relawan_pelatihan;
create policy "Kelola pelatihan sesuai hak akses anggota" on public.relawan_pelatihan for all
  using (exists (select 1 from public.relawan_anggota a where a.id = anggota_id and public.pd_kelola_org(a.organisasi_id)))
  with check (exists (select 1 from public.relawan_anggota a where a.id = anggota_id and public.pd_kelola_org(a.organisasi_id)));

-- Supaya tabel ini juga dikecualikan kalau pengaman dipasang ulang di kemudian hari (lihat BACKUP/README bagian pengaman)
create or replace function public.pd_pasang_pengaman_operator() returns integer
language plpgsql security definer set search_path = public as $$
declare t text; n integer := 0;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename not in ('profiles', 'pmi_organisasi', 'relawan', 'relawan_anggota', 'relawan_qr', 'relawan_sekolah', 'relawan_pelatihan')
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
    continue when nama is null or nama in ('profiles', 'pmi_organisasi', 'relawan', 'relawan_anggota', 'relawan_qr', 'relawan_sekolah', 'relawan_pelatihan');
    begin
      execute format('drop policy if exists pd_operator_hanya_relawan on public.%I', nama);
      execute format('create policy pd_operator_hanya_relawan on public.%I as restrictive for all using (public.pd_role() is distinct from ''operator'') with check (public.pd_role() is distinct from ''operator'')', nama);
    exception when others then
      null;
    end;
  end loop;
end $$;
revoke all on function public.pd_pengaman_tabel_baru() from public, anon, authenticated;

-- ---------- 2. Formulir publik: tambah parameter p_pelatihan (daftar riwayat pelatihan) ----------
-- Fungsi lama (tanpa p_pelatihan) dihapus supaya tidak ada dua versi yang bentrok
drop function if exists public.daftar_relawan(text, text, text, text, text, date, text, text, text, text, text, text, text, text, boolean, boolean, text, uuid);

create or replace function public.daftar_relawan(
  p_slug text, p_kode text, p_jenis text, p_nama text, p_jk text, p_tgl date, p_asal text, p_kelas text,
  p_alamat text, p_hp text, p_email text, p_gol text, p_darurat_nama text, p_darurat_hp text,
  p_setuju boolean, p_wali_setuju boolean default false, p_website text default '', p_sekolah_id uuid default null,
  p_pelatihan jsonb default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  o record; q record; v_jenis text; v_asal text; v_hp text; v_nama text; v_id uuid; v_n int; v_sekolah uuid; v_sk text;
  v_anak boolean := false; v_wnama text; v_whp text; v_pel jsonb; v_pnama text; v_thn int;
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

  -- QR umum: pendaftar boleh memilih sekolah dari daftar PMI ini (sekolah QR yang sudah terkunci tidak bisa diganti)
  v_sekolah := q.sekolah_id;
  if v_sekolah is null and p_sekolah_id is not null and btrim(coalesce(q.asal, '')) = '' then
    select s.id, s.nama into v_sekolah, v_sk from public.relawan_sekolah s where s.id = p_sekolah_id and s.organisasi_id = o.id;
    if v_sekolah is null then
      return json_build_object('ok', false, 'pesan', 'Sekolah yang dipilih tidak valid. Muat ulang halaman lalu pilih lagi.');
    end if;
    v_asal := v_sk;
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
      left(nullif(v_wnama, ''), 100), left(nullif(v_whp, ''), 16), 'qr', q.id, (v_anak and coalesce(p_wali_setuju, false)), now(), v_sekolah)
  on conflict (organisasi_id, lower(nama_lengkap), no_hp) do nothing
  returning id into v_id;

  if v_id is null then
    return json_build_object('ok', false, 'pesan', 'Anda sudah terdaftar sebelumnya. Tunggu verifikasi dari pengurus PMI.');
  end if;

  -- riwayat pelatihan (boleh lebih dari satu, boleh kosong); baris tanpa nama diabaikan
  if p_pelatihan is not null and jsonb_typeof(p_pelatihan) = 'array' then
    for v_pel in select value from jsonb_array_elements(p_pelatihan) limit 20 loop
      v_pnama := btrim(coalesce(v_pel->>'nama', ''));
      continue when char_length(v_pnama) < 2;
      v_thn := null;
      if (v_pel->>'tahun') ~ '^[0-9]{4}$' and (v_pel->>'tahun')::int between 1980 and extract(year from now())::int then
        v_thn := (v_pel->>'tahun')::int;
      end if;
      insert into public.relawan_pelatihan (anggota_id, nama, pelaksana, jenis, tahun, sertifikat)
      values (v_id, left(v_pnama, 150),
        left(nullif(btrim(coalesce(v_pel->>'pelaksana', '')), ''), 150),
        left(nullif(btrim(coalesce(v_pel->>'jenis', '')), ''), 100),
        v_thn, coalesce((v_pel->>'sertifikat')::boolean, false));
    end loop;
  end if;

  return json_build_object('ok', true, 'id', v_id);
exception when others then
  return json_build_object('ok', false, 'pesan', 'Pendaftaran gagal. Silakan coba lagi.');
end $$;

revoke all on function public.daftar_relawan(text, text, text, text, text, date, text, text, text, text, text, text, text, text, boolean, boolean, text, uuid, jsonb) from public;
grant execute on function public.daftar_relawan(text, text, text, text, text, date, text, text, text, text, text, text, text, text, boolean, boolean, text, uuid, jsonb) to anon, authenticated;
