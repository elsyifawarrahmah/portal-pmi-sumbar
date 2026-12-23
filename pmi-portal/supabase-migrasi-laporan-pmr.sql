-- Laporan Pembinaan PMR beserta foto. Jalankan sekali.
create table if not exists public.pmi_laporan_pmr (
  id uuid primary key default gen_random_uuid(),
  organisasi_id uuid not null references public.pmi_organisasi(id) on delete cascade,
  tanggal date not null,
  sekolah text not null check (char_length(btrim(sekolah)) between 3 and 150),
  materi text not null check (char_length(btrim(materi)) between 3 and 500),
  peserta int not null check (peserta between 1 and 5000),
  catatan text,
  foto text,
  created_at timestamptz not null default now()
);
alter table public.pmi_laporan_pmr enable row level security;
drop policy if exists pd_operator_hanya_relawan on public.pmi_laporan_pmr;
drop policy if exists laporan_lihat on public.pmi_laporan_pmr;
create policy laporan_lihat on public.pmi_laporan_pmr for select to authenticated
  using (public.pd_lihat_semua() or (public.pd_role() = 'operator' and organisasi_id = public.pd_org()));
drop policy if exists laporan_kelola on public.pmi_laporan_pmr;
create policy laporan_kelola on public.pmi_laporan_pmr for all to authenticated
  using (public.pd_kelola_org(organisasi_id)) with check (public.pd_kelola_org(organisasi_id));

-- Foto disimpan privat, dalam folder per PMI
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('laporan-pmr', 'laporan-pmr', false, 2097152, array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists laporan_foto_lihat on storage.objects;
create policy laporan_foto_lihat on storage.objects for select to authenticated
  using (bucket_id = 'laporan-pmr' and (public.pd_lihat_semua() or (public.pd_role() = 'operator' and (storage.foldername(name))[1] = public.pd_org()::text)));
drop policy if exists laporan_foto_unggah on storage.objects;
create policy laporan_foto_unggah on storage.objects for insert to authenticated
  with check (bucket_id = 'laporan-pmr' and public.pd_kelola_org(((storage.foldername(name))[1])::uuid));
