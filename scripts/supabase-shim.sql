-- supabase-shim.sql - the managed-Supabase surface Lyra's migrations assume, for a plain Postgres.
--
-- Used by scripts/migrate-from-zero.sh (build the schema) and scripts/restore-drill.sh (the empty database
-- a backup is restored into). It is the MINIMUM for vanilla Postgres to accept the migrations - the auth
-- schema, auth.uid(), the anon/authenticated/service_role roles - not a Supabase emulation.
create extension if not exists pgcrypto;
create extension if not exists "uuid-ossp";

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  -- Supabase's auth.users carries this jsonb; the on_auth_user_created -> handle_new_user
  -- trigger (018_gekko_member.sql) reads new.raw_user_meta_data, so the shim must expose it
  -- or any insert into auth.users errors. Empty default keeps the trigger's coalesce paths honest.
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
-- Stable stand-in for Supabase's request-scoped auth.uid(); RLS policies only need it
-- to exist and be callable, not to resolve a real session here.
create or replace function auth.uid() returns uuid
language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

grant usage on schema public to anon, authenticated, service_role;
-- Supabase grants authenticated/anon USAGE on the auth schema so RLS policies (and our fence
-- test) can call auth.uid(); without it a non-owner role gets "permission denied for schema auth".
grant usage on schema auth to anon, authenticated, service_role;
