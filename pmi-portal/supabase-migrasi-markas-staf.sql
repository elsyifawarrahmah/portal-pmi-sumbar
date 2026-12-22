-- Daftar Kepala Markas dan staf tiap PMI. Jalankan sekali; jalankan ulang bila migrasi operator dijalankan ulang.
create table if not exists public.pmi_markas_staf (
  id uuid primary key default gen_random_uuid(),
  organisasi_id uuid not null references public.pmi_organisasi(id) on delete cascade,
  jabatan text not null check (jabatan in ('Kepala Markas', 'Staf')),
  nama text not null check (char_length(btrim(nama)) between 2 and 100),
  tugas text,
  created_at timestamptz not null default now()
);
alter table public.pmi_markas_staf enable row level security;
drop policy if exists pd_operator_hanya_relawan on public.pmi_markas_staf;
drop policy if exists markas_lihat on public.pmi_markas_staf;
create policy markas_lihat on public.pmi_markas_staf for select
  using (public.pd_lihat_semua() or (public.pd_role() = 'operator' and organisasi_id = public.pd_org()));
drop policy if exists markas_kelola on public.pmi_markas_staf;
create policy markas_kelola on public.pmi_markas_staf for all
  using (public.pd_kelola_org(organisasi_id)) with check (public.pd_kelola_org(organisasi_id));
