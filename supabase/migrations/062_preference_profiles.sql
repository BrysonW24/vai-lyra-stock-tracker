-- 062_preference_profiles.sql
-- Applied to the live database (before migration tracking).
-- What a signed-in person wants to hear about (v0.152.0): the company sizes they tick at setup, and
-- later the rest of the profile in src/lib/preferences/profile.ts. One row per account, the whole
-- profile as JSON, cleaned by normaliseProfile on every read and write - unknown values are dropped.
--
-- The app writes it with the signed-in session (src/app/api/preferences/route.ts), so RLS holds each
-- person to their own row. Deleting the account deletes it (cascade from profiles). Everything that
-- reads it tolerated the table being absent before application: a missing table read as no choice made.
-- Idempotent + additive (safe to re-run).

create table if not exists public.preference_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  profile jsonb not null default '{}'::jsonb check (pg_column_size(profile) <= 8192),
  updated_at timestamptz not null default now()
);

alter table public.preference_profiles enable row level security;

drop policy if exists preference_profiles_owner_all on public.preference_profiles;
create policy preference_profiles_owner_all on public.preference_profiles
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
