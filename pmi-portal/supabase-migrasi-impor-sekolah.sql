-- =====================================================================
--  IMPOR SEKOLAH OTOMATIS (dari OpenStreetMap) untuk Peta Sekolah
--  Cara pakai: Supabase > SQL Editor > New query > tempel > Run. Aman dijalankan berulang.
--  Jalankan SETELAH supabase-migrasi-relawan-peta.sql.
--
--  Fungsi relawan_impor_sekolah(p_org, p_data) memasukkan banyak sekolah sekaligus ke satu PMI.
--  Memakai hak akses pemanggil (RLS): admin bisa untuk PMI mana pun, operator kab/kota hanya PMI-nya,
--  operator Provinsi tidak bisa menambah sekolah. Nama yang sudah ada (tanpa memperhatikan huruf
--  besar/kecil) dilewati. Mengembalikan jumlah sekolah yang benar-benar baru dimasukkan.
-- =====================================================================
create or replace function public.relawan_impor_sekolah(p_org uuid, p_data jsonb) returns integer
language plpgsql security invoker set search_path = public as $$
declare n integer;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'array' then raise exception 'Data impor tidak valid'; end if;
  if jsonb_array_length(p_data) > 1000 then raise exception 'Maksimal 1000 sekolah per kiriman'; end if;
  with b as (
    insert into public.relawan_sekolah (organisasi_id, nama, alamat, lat, lng)
    select p_org,
           left(btrim(x->>'nama'), 150),
           left(nullif(btrim(coalesce(x->>'alamat', '')), ''), 300),
           (x->>'lat')::double precision,
           (x->>'lng')::double precision
    from jsonb_array_elements(p_data) x
    where char_length(btrim(coalesce(x->>'nama', ''))) >= 3
      and (x->>'lat') ~ '^-?[0-9]+(\.[0-9]+)?$' and (x->>'lng') ~ '^-?[0-9]+(\.[0-9]+)?$'
      and (x->>'lat')::double precision between -90 and 90
      and (x->>'lng')::double precision between -180 and 180
    on conflict (organisasi_id, lower(btrim(nama))) do nothing
    returning 1
  ) select count(*) into n from b;
  return n;
end $$;
revoke all on function public.relawan_impor_sekolah(uuid, jsonb) from public, anon;
grant execute on function public.relawan_impor_sekolah(uuid, jsonb) to authenticated;
