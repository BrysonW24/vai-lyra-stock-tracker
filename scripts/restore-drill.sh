#!/usr/bin/env bash
# restore-drill.sh - prove that a copy of Lyra's database can be brought back whole. MADE-UP ROWS ONLY.
#
#   1. build a database from the migrations, as a new install does
#   2. put made-up rows in every table (scripts/restore-drill-rows.sql)
#   3. back it up (scripts/db-backup.sh)
#   4. restore it into a second, empty database (scripts/db-restore.sh), as a role that is NOT a superuser,
#      because a new Supabase project does not give one
#   5. compare the two: contents of every table, constraints, policies, grants, functions, triggers, and
#      the rights a new table is given
#   6. use the restored one: a new sign-up gets its profile, and one reader still cannot see another's rows
#
# Both databases give the API roles every right on whatever is created next, as Supabase does. A dump says who
# has a right, never who lost one, so without this the drill passes while closed functions come back open.
#
# It also proves the checks can fail: a backup cut short is refused and writes nothing, one that does not
# compare the same writes nothing, a database in use is refused, and each kind of damage (a lost row, a
# changed value, a missing policy, a closed function opened ...) shows in the comparison.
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
# Every database here is thrown away, so nothing waits for the disk. For this script's own connections only.
export PGOPTIONS="-c synchronous_commit=off"

admin() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
clean() {
  admin -d postgres -c "set client_min_messages = error" -c "drop database if exists $SOURCE" -c "drop database if exists $TARGET" -c "drop role if exists $ROLE"
}
trap 'clean || true; rm -rf "$work"' EXIT
restore() { PGUSER="$ROLE" PGPASSWORD="$ROLE_PASSWORD" DATABASE_URL="dbname=$TARGET" bash scripts/db-restore.sh "$1"; }
fail() { echo "restore-drill FAILED: $1" >&2; exit 1; }
# What Supabase sets for the role that creates Lyra's tables: anon may use the next one unless a migration says no.
supabase_default_rights() {
  local kind
  for kind in tables functions sequences; do
    admin -d "$1" -c "alter default privileges for role $2 in schema public grant all on $kind to anon, authenticated, service_role"
  done
}
target_is_empty() {
  [ "$(admin -d "$TARGET" -c "select (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public') + (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')) + (select count(*) from auth.users)")" = "0" ]
}

clean
admin -d postgres -c "create database $SOURCE" -c "create role $ROLE login bypassrls password '$ROLE_PASSWORD'" -c "create database $TARGET owner $ROLE"

echo "restore-drill 1: building the source from the migrations"
admin -d "$SOURCE" -f scripts/supabase-shim.sql
supabase_default_rights "$SOURCE" current_user
DATABASE_URL="dbname=$SOURCE" bash scripts/migrate-from-zero.sh > "$work/build.log" 2>&1 || { tail -20 "$work/build.log" >&2; fail "the schema did not build"; }
tail -1 "$work/build.log"

echo "restore-drill 2: made-up rows in every table"
admin -d "$SOURCE" -f scripts/restore-drill-rows.sql

echo "restore-drill 3: backing up"
DATABASE_URL="dbname=$SOURCE" bash scripts/db-backup.sh "$work/backup"

echo "restore-drill 4: an empty database with only what a new Supabase project has"
admin -d "$TARGET" -f scripts/supabase-shim.sql
admin -d "$TARGET" -c "grant usage, create on schema auth to $ROLE" -c "grant all on auth.users to $ROLE"
supabase_default_rights "$TARGET" "$ROLE"

cp -R "$work/backup" "$work/cut-short"
size=$(wc -c < "$work/backup/public.dump")
head -c $((size * 2 / 3)) "$work/backup/public.dump" > "$work/cut-short/public.dump"
if restore "$work/cut-short" > "$work/cut-short.log" 2>&1; then fail "a backup cut short was accepted"; fi
target_is_empty || fail "a backup cut short left something behind"
echo "  a backup cut short is refused, and the target is still empty"

cp -R "$work/backup" "$work/not-the-same"
echo "rows|public.a_table_that_is_not_there|1|none" >> "$work/not-the-same/fingerprint.txt"
if restore "$work/not-the-same" > "$work/not-the-same.log" 2>&1; then fail "a restore that does not match its backup was accepted"; fi
grep -q 'NOT THE SAME' "$work/not-the-same.log" || fail "a restore that does not match was refused for the wrong reason"
target_is_empty || fail "a restore that does not match its backup was kept"
echo "  a restore that does not match its backup is refused, and the target is still empty"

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
damage "a right given to everyone" "grant" "grant select on public.portfolio_positions to public"
damage "a closed function opened" "grant" "do \$\$ begin execute (select format('grant execute on function %s to anon', p.oid::regprocedure) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') order by 1 limit 1); end \$\$"
damage "a sequence set back" "sequence" "alter sequence public.scout_runs_id_seq restart with 1"
damage "no rights on the next table" "default right" "alter default privileges for role $ROLE in schema public revoke all on tables from anon, authenticated, service_role"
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
admin -d "$TARGET" <<SQL
begin;
set local role $ROLE;
create table public.the_next_migration (id int);
do \$\$ begin
  if not has_table_privilege('service_role', 'public.the_next_migration', 'insert') then
    raise exception 'the next table made in the restored database cannot be written by the server';
  end if;
end \$\$;
rollback;
SQL
echo "  the next table gets the rights it would have had"
admin -d "$TARGET" -f scripts/rls-tenant-fence.sql > /dev/null
echo "  one reader still cannot see another's rows"

echo ""
echo "restore-drill OK - made-up rows only; the real database was not touched"
