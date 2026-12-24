#!/usr/bin/env bash
# restore-drill.sh - prove that a copy of Lyra's database can be brought back whole. MADE-UP ROWS ONLY.
#
#   1. build a database from the migrations, as a new install does
#   2. put made-up rows in every table (scripts/restore-drill-rows.sql)
#   3. back it up (scripts/db-backup.sh)
#   4. restore it into a second, empty database (scripts/db-restore.sh), as a role that is NOT a superuser,
#      because a new Supabase project does not give one
#   5. compare the two: contents of every table, constraints, policies, grants, functions, triggers
#   6. use the restored one: a new sign-up gets its profile, and one reader still cannot see another's rows
#
# It also proves the checks can fail: a backup cut short is refused and writes nothing, a database in use is
# refused, and each kind of damage (a lost row, a changed value, a missing policy ...) shows in the comparison.
#
# What it does NOT prove: anything about the real database. It never connects to it, and this script refuses
# any server that is not on this machine. The same two scripts are what a real backup would use.
#
# Usage:  PGHOST=localhost PGUSER=postgres PGPASSWORD=... bash scripts/restore-drill.sh
#         The user must be able to create databases and roles. Needs psql and pg_dump 16 or later.
set -euo pipefail
cd "$(dirname "$0")/.."

case "${PGHOST:-}" in
  localhost | 127.0.0.1 | ::1 | /*) ;;
  *) echo "restore-drill: PGHOST must be a server on this machine, so nothing was done" >&2; exit 2 ;;
esac

SOURCE=lyra_drill_source
TARGET=lyra_drill_restored
ROLE=lyra_drill_restorer
ROLE_PASSWORD="$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
work="$(mktemp -d)"

admin() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
clean() {
  admin -d postgres -c "set client_min_messages = error" -c "drop database if exists $SOURCE" -c "drop database if exists $TARGET" -c "drop role if exists $ROLE"
}
trap 'clean || true; rm -rf "$work"' EXIT
restore() { PGUSER="$ROLE" PGPASSWORD="$ROLE_PASSWORD" DATABASE_URL="dbname=$TARGET" bash scripts/db-restore.sh "$1"; }
fail() { echo "restore-drill FAILED: $1" >&2; exit 1; }

clean
admin -d postgres -c "create database $SOURCE" -c "create role $ROLE login bypassrls password '$ROLE_PASSWORD'" -c "create database $TARGET owner $ROLE"

echo "restore-drill 1: building the source from the migrations"
DATABASE_URL="dbname=$SOURCE" bash scripts/migrate-from-zero.sh > "$work/build.log" 2>&1 || { tail -20 "$work/build.log" >&2; fail "the schema did not build"; }
tail -1 "$work/build.log"

echo "restore-drill 2: made-up rows in every table"
admin -d "$SOURCE" -f scripts/restore-drill-rows.sql

echo "restore-drill 3: backing up"
DATABASE_URL="dbname=$SOURCE" bash scripts/db-backup.sh "$work/backup"

echo "restore-drill 4: an empty database with only what a new Supabase project has"
admin -d "$TARGET" -f scripts/supabase-shim.sql
admin -d "$TARGET" -c "grant usage, create on schema auth to $ROLE" -c "grant all on auth.users to $ROLE"

cp -R "$work/backup" "$work/cut-short"
size=$(wc -c < "$work/backup/public.dump")
head -c $((size * 2 / 3)) "$work/backup/public.dump" > "$work/cut-short/public.dump"
if restore "$work/cut-short" > "$work/cut-short.log" 2>&1; then fail "a backup cut short was accepted"; fi
left=$(admin -d "$TARGET" -c "select (select count(*) from pg_tables where schemaname = 'public') + (select count(*) from auth.users)")
[ "$left" = "0" ] || fail "a backup cut short left something behind"
echo "  a backup cut short is refused, and the target is still empty"

began=$(date +%s)
restore "$work/backup"
echo "  restored and compared in $(($(date +%s) - began)) seconds, as a role that is not a superuser"

if restore "$work/backup" > "$work/again.log" 2>&1; then fail "a database already in use was written over"; fi
grep -q 'already has tables or accounts' "$work/again.log" || fail "a database in use was refused for the wrong reason"
echo "  a database already in use is refused"

echo "restore-drill 5: the comparison notices each kind of damage"
# Do something to the restored database, take its fingerprint, and undo it.
fingerprint_after() {
  { echo "begin;"; echo "$1;"; cat scripts/db-fingerprint.sql; echo "rollback;"; } | admin -d "$TARGET" > "$work/after.txt"
}
damage() {
  fingerprint_after "$3"
  diff "$work/backup/fingerprint.txt" "$work/after.txt" > "$work/difference" && fail "the comparison did not notice $1"
  grep -q "^[<>] $2|" "$work/difference" || fail "$1 did not show under '$2'"
  echo "  noticed: $1"
}
# With nothing damaged it finds nothing, so what it notices below is the damage.
fingerprint_after "set local application_name = 'undamaged'"
cmp -s "$work/after.txt" "$work/backup/fingerprint.txt" || fail "the restored database differs with no damage done"
damage "a lost row" "rows" "delete from public.stock_candles where candle_time = (select max(candle_time) from public.stock_candles)"
damage "a changed value" "rows" "update public.portfolio_positions set quantity = quantity + 1 where id = (select id from public.portfolio_positions order by id limit 1)"
damage "a missing policy" "policy" "do \$\$ begin execute (select format('drop policy %I on public.%I', policyname, tablename) from pg_policies where schemaname = 'public' and tablename = 'portfolio_positions' order by 1 limit 1); end \$\$"
damage "row security switched off" "row security" "alter table public.portfolio_positions disable row level security"
damage "a missing foreign key" "constraint" "do \$\$ begin execute (select format('alter table %s drop constraint %I', conrelid::regclass, conname) from pg_constraint where contype = 'f' and conrelid = 'public.portfolio_positions'::regclass order by 1 limit 1); end \$\$"
damage "a missing index" "index" "do \$\$ begin execute (select format('drop index public.%I', indexname) from pg_indexes i where schemaname = 'public' and not exists (select 1 from pg_constraint c where c.conname = i.indexname) order by 1 limit 1); end \$\$"
damage "a right given to everyone" "grant" "grant select on public.portfolio_positions to anon"
damage "the sign-up trigger gone" "trigger" "drop trigger on_auth_user_created on auth.users"

echo "restore-drill 6: using the restored database"
admin -d "$TARGET" <<'SQL'
insert into auth.users (id, email) values ('33333333-3333-3333-3333-333333333333', 'new-sign-up@example.invalid');
do $$ begin
  if not exists (select 1 from public.profiles where id = '33333333-3333-3333-3333-333333333333') then
    raise exception 'a new sign-up in the restored database got no profile';
  end if;
end $$;
SQL
echo "  a new sign-up gets its profile"
admin -d "$TARGET" -f scripts/rls-tenant-fence.sql > /dev/null
echo "  one reader still cannot see another's rows"

echo ""
echo "restore-drill OK - made-up rows only; the real database was not touched"
