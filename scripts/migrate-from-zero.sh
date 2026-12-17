#!/usr/bin/env bash
# migrate-from-zero.sh - prove the WHOLE schema builds on an empty database.
#
# The 0.36.0 incident: four migrations had never reached production, and a fresh clone
# could not build the schema at all because one migration indexed columns another had
# not yet added. The static dup/shape gate catches numbering collisions; THIS gate
# catches the real thing - it applies every migration, in order, against a throwaway
# Postgres, exactly like a new install does. If this script is red, a fresh clone is
# broken, whatever CI's unit tests say.
#
# Usage:  DATABASE_URL=postgres://... scripts/migrate-from-zero.sh
# CI:     runs against the postgres:16 service container on every push/PR.
# Local:  createdb lyra_scratch && DATABASE_URL=postgres:///lyra_scratch scripts/migrate-from-zero.sh
#
# The shim below stands in for the managed-Supabase surface the migrations assume
# (auth schema, auth.uid(), anon/authenticated roles) - it is the MINIMUM for vanilla
# Postgres to accept them, not a Supabase emulation.

set -euo pipefail

if [ -z "${DATABASE_URL:-}" ]; then
  echo "migrate-from-zero: DATABASE_URL is required" >&2
  exit 2
fi

PSQL="psql $DATABASE_URL -q -v ON_ERROR_STOP=1"

echo "migrate-from-zero: shimming the Supabase surface (auth schema, roles, extensions)"
$PSQL <<'SQL'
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
SQL

count=0
for f in $(find supabase/migrations -maxdepth 1 -name '*.sql' | sort); do
  echo "  applying $(basename "$f")"
  $PSQL -f "$f"
  count=$((count + 1))
done

echo "migrate-from-zero: applying sql/_apply_all_scanner_schema.sql (worker-column reconcile)"
$PSQL -f sql/_apply_all_scanner_schema.sql

echo "migrate-from-zero: asserting the RLS tenant fence (scripts/rls-tenant-fence.sql)"
$PSQL -f scripts/rls-tenant-fence.sql

echo "migrate-from-zero: asserting that ending a subscription forgets an unjoined person (scripts/unjoined-person.sql)"
$PSQL -f scripts/unjoined-person.sql

echo "migrate-from-zero: asserting the trade functions are callable by signed-in accounts only (scripts/trade-function-grants.sql)"
$PSQL -f scripts/trade-function-grants.sql
echo "migrate-from-zero: asserting a chat buy keeps its fee and day, and undo restores them (scripts/trade-fee-day.sql)"
$PSQL -f scripts/trade-fee-day.sql
echo "migrate-from-zero: asserting undo keeps a lot the reader changed since the buy (scripts/undo-keeps-account-changes.sql)"
$PSQL -f scripts/undo-keeps-account-changes.sql
echo "migrate-from-zero: asserting no currency is guessed: no default, a trade with none saved is refused and changes nothing (scripts/currency-not-guessed.sql)"
$PSQL -f scripts/currency-not-guessed.sql
echo "migrate-from-zero: asserting setup adds a ticker once under its lock and leaves lots alone (scripts/add-holdings-if-absent.sql)"
$PSQL -f scripts/add-holdings-if-absent.sql
echo "migrate-from-zero: asserting the reader-memory cap and expiry hold on a direct write (scripts/person-facts-limits.sql)"
$PSQL -f scripts/person-facts-limits.sql
echo "migrate-from-zero: asserting recent views and searches are capped and pruned (scripts/recent-tickers-prune.sql)"
$PSQL -f scripts/recent-tickers-prune.sql
echo "migrate-from-zero: asserting stored chat turns are capped (scripts/chat-turns-prune.sql)"
$PSQL -f scripts/chat-turns-prune.sql

tables=$($PSQL -t -A -c "select count(*) from information_schema.tables where table_schema = 'public'")
echo ""
echo "migrate-from-zero OK - $count migrations + reconcile applied cleanly; RLS fence proven; $tables public tables built from zero"
