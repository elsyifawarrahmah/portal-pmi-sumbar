-- =====================================================================
--  PILIH SEKOLAH DI FORMULIR PENDAFTARAN
--  Cara pakai: Supabase > SQL Editor > New query > tempel > Run. Aman dijalankan berulang.
--  Jalankan SETELAH supabase-migrasi-relawan-peta.sql dan supabase-migrasi-impor-sekolah.sql.
--
--  Untuk kode QR UMUM (tanpa sekolah/instansi tertentu), formulir menampilkan daftar sekolah PMI itu
--  sebagai pilihan yang bisa dicari. Pendaftar yang memilih sekolah otomatis tercatat di sekolah itu dan
--  muncul di Peta Sekolah. Kode QR khusus satu sekolah tetap terkunci ke sekolahnya.
--  Pendaftar yang sekolahnya tidak ada di daftar tetap bisa mengetik sendiri.
-- =====================================================================

-- Fungsi lama (tanpa p_sekolah_id) dihapus supaya tidak ada dua versi yang bentrok
drop function if exists public.daftar_relawan(text, text, text, text, text, date, text, text, text, text, text, text, text, text, boolean, boolean, text);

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
  return json_build_object('ok', true, 'nama', o.nama, 'slug', o.slug, 'jenis', q.jenis,
    'asal', coalesce((select s.nama from public.relawan_sekolah s where s.id = q.sekolah_id), q.asal),
    -- QR umum (tanpa sekolah/instansi tertentu): kirim daftar sekolah PMI ini supaya pendaftar memilih, bukan mengetik
    'daftar_sekolah', case when q.sekolah_id is null and btrim(coalesce(q.asal, '')) = ''
      then coalesce((select json_agg(json_build_object('id', x.id, 'nama', x.nama) order by x.nama)
                     from (select id, nama from public.relawan_sekolah where organisasi_id = o.id order by nama limit 2000) x), '[]'::json)
      else null end);
end $$;

create or replace function public.daftar_relawan(
  p_slug text, p_kode text, p_jenis text, p_nama text, p_jk text, p_tgl date, p_asal text, p_kelas text,
  p_alamat text, p_hp text, p_email text, p_gol text, p_darurat_nama text, p_darurat_hp text,
  p_setuju boolean, p_wali_setuju boolean default false, p_website text default '', p_sekolah_id uuid default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  o record; q record; v_jenis text; v_asal text; v_hp text; v_nama text; v_id uuid; v_n int; v_sekolah uuid; v_sk text;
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
  return json_build_object('ok', true, 'id', v_id);
exception when others then
  return json_build_object('ok', false, 'pesan', 'Pendaftaran gagal. Silakan coba lagi.');
end $$;



revoke all on function public.daftar_relawan(text, text, text, text, text, date, text, text, text, text, text, text, text, text, boolean, boolean, text, uuid) from public;
grant execute on function public.daftar_relawan(text, text, text, text, text, date, text, text, text, text, text, text, text, text, boolean, boolean, text, uuid) to anon, authenticated;
revoke all on function public.info_pendaftaran(text, text) from public;
grant execute on function public.info_pendaftaran(text, text) to anon, authenticated;
