-- Operator PMI kab/kota hanya boleh membaca baris Data Relawan milik PMI-nya
drop policy if exists pd_relawan_daerah on public.relawan;
create policy pd_relawan_daerah on public.relawan as restrictive for select
  using (public.pd_role() is distinct from 'operator' or public.pd_operator_prov() or organisasi_id = public.pd_org());
