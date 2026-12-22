-- Jalankan sekali di Supabase > SQL Editor. Tabel hanya diakses server (service role).
create table if not exists public.portal_push (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  langganan jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.portal_push enable row level security;
