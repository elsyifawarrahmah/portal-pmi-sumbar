-- Pendaftar baru: asal wajib diisi, dan satu orang hanya boleh terdaftar sekali. Data lama tidak diubah.
create or replace function public.jaga_pendaftar() returns trigger language plpgsql security definer set search_path = public as $$
declare v_nama text; v_hp text;
begin
  if coalesce(btrim(new.asal), '') = '' then
    raise exception 'PMI: Asal sekolah / instansi wajib diisi.';
  end if;
  v_nama := lower(regexp_replace(btrim(new.nama_lengkap), '\s+', ' ', 'g'));
  v_hp := regexp_replace(regexp_replace(coalesce(new.no_hp, ''), '\D', '', 'g'), '^62', '0');
  perform pg_advisory_xact_lock(hashtext(v_nama));
  if exists (select 1 from public.relawan_anggota a
      where lower(regexp_replace(btrim(a.nama_lengkap), '\s+', ' ', 'g')) = v_nama
        and ((v_hp <> '' and regexp_replace(regexp_replace(coalesce(a.no_hp, ''), '\D', '', 'g'), '^62', '0') = v_hp)
          or a.tanggal_lahir = new.tanggal_lahir)) then
    raise exception 'PMI: Data dengan nama ini sudah terdaftar. Hubungi pengurus PMI bila ada yang perlu diubah.';
  end if;
  return new;
end $$;
drop trigger if exists jaga_pendaftar on public.relawan_anggota;
create trigger jaga_pendaftar before insert on public.relawan_anggota for each row execute function public.jaga_pendaftar();
