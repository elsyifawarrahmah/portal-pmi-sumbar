-- Nomor anggota resmi, hanya diberikan Provinsi. Jalankan sekali.
alter table public.relawan_anggota add column if not exists nomor_anggota text;
create unique index if not exists relawan_nomor_unik on public.relawan_anggota (upper(btrim(nomor_anggota))) where nomor_anggota is not null;

-- Operator daerah tidak bisa mengisi atau mengubah nomor lewat jalur mana pun
create or replace function public.jaga_nomor_anggota() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'INSERT' and new.nomor_anggota is not null) or (tg_op = 'UPDATE' and new.nomor_anggota is distinct from old.nomor_anggota) then
    if not coalesce(public.pd_role() = 'admin' or public.pd_operator_prov(), false) then
      raise exception 'Nomor anggota hanya diberikan oleh PMI Provinsi.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists jaga_nomor_anggota on public.relawan_anggota;
create trigger jaga_nomor_anggota before insert or update on public.relawan_anggota for each row execute function public.jaga_nomor_anggota();

create or replace function public.beri_nomor_anggota(p_id uuid, p_nomor text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.pd_role() = 'admin' or public.pd_operator_prov(), false) then
    raise exception 'Nomor anggota hanya diberikan oleh PMI Provinsi.';
  end if;
  update public.relawan_anggota set nomor_anggota = nullif(btrim(p_nomor), '') where id = p_id and status = 'aktif';
  if not found then raise exception 'Relawan aktif tidak ditemukan.'; end if;
end $$;
revoke all on function public.beri_nomor_anggota(uuid, text) from public, anon;
grant execute on function public.beri_nomor_anggota(uuid, text) to authenticated;
