-- =====================================================================
--  OPERATOR PMI PROVINSI = TAMPILAN LENGKAP (seperti admin)
--  Cara pakai: Supabase > SQL Editor > New query > tempel > Run. Aman dijalankan berulang.
--  Jalankan SETELAH supabase-migrasi-relawan-penguatan.sql dan supabase-migrasi-relawan-peta.sql.
--
--  Aturan sesudah file ini:
--   - Operator PMI KAB/KOTA: tetap hanya bagian Relawan (tabel lain terkunci, hanya profil sendiri terlihat).
--   - Operator PMI PROVINSI: dikecualikan dari penguncian itu. Dashboard, semua menu, dan data
--     (logistik, donasi, dst) tampil dan bisa dipakai seperti petugas, termasuk melihat daftar akun.
--   - Yang TETAP khusus admin: mengubah peran akun, mengubah data Relawan lama, dan menambah
--     operator tingkat Provinsi.
--   - Operator Provinsi tetap tidak bisa menyetujui pendaftar PMI lain (hanya memantau).
--  Untuk menjadikan satu orang admin penuh, ubah perannya menjadi admin (bukan operator).
-- =====================================================================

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
    execute format('create policy pd_operator_hanya_relawan on public.%I as restrictive for all using ((public.pd_role() is distinct from ''operator'' or public.pd_operator_prov())) with check ((public.pd_role() is distinct from ''operator'' or public.pd_operator_prov()))', t);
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
      execute format('create policy pd_operator_hanya_relawan on public.%I as restrictive for all using ((public.pd_role() is distinct from ''operator'' or public.pd_operator_prov())) with check ((public.pd_role() is distinct from ''operator'' or public.pd_operator_prov()))', nama);
    exception when others then
      null;
    end;
  end loop;
end $$;
revoke all on function public.pd_pengaman_tabel_baru() from public, anon, authenticated;

-- Daftar akun: operator kab/kota hanya melihat profilnya sendiri; operator Provinsi melihat semua
drop policy if exists pd_operator_profil_sendiri on public.profiles;
create policy pd_operator_profil_sendiri on public.profiles as restrictive for select
  using (public.pd_role() is distinct from 'operator' or id = auth.uid() or public.pd_operator_prov());

-- pasang ulang ke semua tabel yang ada
select public.pd_pasang_pengaman_operator();
