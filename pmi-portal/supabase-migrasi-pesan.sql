-- Pesan antara operator daerah dan Provinsi. Jalankan sekali.
create table if not exists public.pmi_pesan (
  id bigint generated always as identity primary key,
  organisasi_id uuid not null references public.pmi_organisasi(id) on delete cascade,
  pengirim uuid not null default auth.uid(),
  nama text,
  dari_prov boolean not null default false,
  isi text not null check (char_length(btrim(isi)) between 1 and 1000),
  created_at timestamptz not null default now()
);
alter table public.pmi_pesan enable row level security;
drop policy if exists pd_operator_hanya_relawan on public.pmi_pesan;

-- Nama dan asal pengirim diisi database, tidak bisa dipalsukan dari browser
create or replace function public.pmi_pesan_isi() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.pengirim := auth.uid();
  new.created_at := now();
  new.nama := (select nama_lengkap from public.profiles where id = auth.uid());
  new.dari_prov := public.pd_role() = 'admin' or public.pd_operator_prov();
  return new;
end $$;
drop trigger if exists pmi_pesan_isi on public.pmi_pesan;
create trigger pmi_pesan_isi before insert on public.pmi_pesan for each row execute function public.pmi_pesan_isi();

drop policy if exists pesan_baca on public.pmi_pesan;
create policy pesan_baca on public.pmi_pesan for select to authenticated
  using (public.pd_role() = 'admin' or public.pd_operator_prov() or (public.pd_role() = 'operator' and organisasi_id = public.pd_org()));
drop policy if exists pesan_kirim on public.pmi_pesan;
create policy pesan_kirim on public.pmi_pesan for insert to authenticated
  with check (public.pd_role() = 'admin' or public.pd_operator_prov() or (public.pd_role() = 'operator' and organisasi_id = public.pd_org()));
