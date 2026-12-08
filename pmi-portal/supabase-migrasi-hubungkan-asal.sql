-- =====================================================================
--  HUBUNGKAN NAMA SEKOLAH YANG DIKETIK PENDAFTAR KE SEKOLAH DI PETA
--  Cara pakai: Supabase > SQL Editor > New query > tempel > Run. Aman dijalankan berulang.
--  Jalankan SETELAH supabase-migrasi-relawan-peta.sql.
--
--  Contoh: pendaftar mengetik "PNP", sedangkan titik di peta bernama "Padang State Polytechnic".
--  Fungsi ini menghubungkan semua pendaftar PMI itu yang mengetik "PNP" (dan belum terhubung) ke
--  sekolah tersebut, dan menyamakan nama sekolahnya dengan nama di peta.
--  Memakai hak akses pemanggil (RLS): admin untuk PMI mana pun, operator kab/kota untuk PMI-nya.
-- =====================================================================
create or replace function public.relawan_hubungkan_asal(p_org uuid, p_asal text, p_sekolah uuid) returns integer
language plpgsql security invoker set search_path = public as $$
declare n integer; v_nama text;
begin
  if btrim(coalesce(p_asal, '')) = '' then raise exception 'Nama asal kosong'; end if;
  select s.nama into v_nama from public.relawan_sekolah s where s.id = p_sekolah and s.organisasi_id = p_org;
  if v_nama is null then raise exception 'Sekolah tidak termasuk PMI ini'; end if;
  with u as (
    update public.relawan_anggota a set sekolah_id = p_sekolah, asal = v_nama
    where a.organisasi_id = p_org and a.sekolah_id is null and lower(btrim(coalesce(a.asal, ''))) = lower(btrim(p_asal))
    returning 1
  ) select count(*) into n from u;
  return n;
end $$;
revoke all on function public.relawan_hubungkan_asal(uuid, text, uuid) from public, anon;
grant execute on function public.relawan_hubungkan_asal(uuid, text, uuid) to authenticated;
