#!/usr/bin/env bash
# db-restore.sh - bring a scripts/db-backup.sh folder back into an EMPTY database, and prove it whole.
#
# The target must be a new project's database: the auth tables and the anon, authenticated and
# service_role roles exist, and Lyra's tables do not. It refuses a database that already has a table in
# the public schema or an account, so it can never write over a live one.
#
# The order matters: accounts first (every table hangs off them), then the public schema, then Lyra's
# sign-up trigger. With the trigger on before the accounts, each account would be given a second profile.
# It is one transaction. Before it commits, the fingerprint of the result is compared with the one taken at
# the backup, line by line. A backup that is cut short, does not fit or does not compare the same leaves the
# target as empty as it was.
#
# A new project gives anon, authenticated and service_role rights on every table and function created in it.
# A dump says who has a right, never who lost one, so those rights are taken off before Lyra's schema is made:
# left on, functions the migrations closed come back open. The ones the source had go on afterwards, so the
# next migration's tables get what they would have had there.
#
# What does NOT come back, to be done by hand: everyone signs in again, and sets up two-step sign-in again
# (sessions and second factors are not copied); and what lives outside the database: the project's sign-in
# settings and links, its keys, and stored files.
#
# Usage:  DATABASE_URL=postgres://... scripts/db-restore.sh <folder>
set -euo pipefail

from="${1:-}"
if [ -z "${DATABASE_URL:-}" ] || [ -z "$from" ]; then
  echo "db-restore: DATABASE_URL and a backup folder are required" >&2
  exit 2
fi
here="$(cd "$(dirname "$0")" && pwd)"
for part in accounts.dump public.dump account-triggers.sql default-rights.sql fingerprint.txt; do
  if [ ! -f "$from/$part" ]; then
    echo "db-restore: the backup has no $part, so nothing was written" >&2
    exit 2
  fi
done
PSQL=(psql "$DATABASE_URL" -X -q -At -v ON_ERROR_STOP=1)

in_use=$("${PSQL[@]}" -c "select (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p')) + (select count(*) from auth.users)")
if [ "$in_use" != "0" ]; then
  echo "db-restore: the target already has tables or accounts, so nothing was written" >&2
  exit 3
fi

umask 077
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Unpacked in full before anything is written, so a file that breaks off half way stops here.
pg_restore --no-owner --file="$work/accounts.sql" "$from/accounts.dump"
# The new project made the public schema and its default grants itself; everything else is Lyra's.
pg_restore --list "$from/public.dump" | grep -vE ' (SCHEMA - public|COMMENT - SCHEMA public|DEFAULT ACL) ?' > "$work/list"
pg_restore --no-owner --use-list="$work/list" --file="$work/public.sql" "$from/public.dump"

# The rights this project gives on whatever is created next, taken off for the restore.
"${PSQL[@]}" > "$work/no-default-rights.sql" <<'SQL'
select distinct format('alter default privileges in schema public revoke all on %s from %s;',
  case d.defaclobjtype when 'r' then 'tables' when 'S' then 'sequences' when 'f' then 'functions' when 'T' then 'types' end,
  case when e.grantee = 0 then 'public' else e.grantee::regrole::text end)
from pg_default_acl d join pg_namespace n on n.oid = d.defaclnamespace, aclexplode(d.defaclacl) e
where n.nspname = 'public' and d.defaclrole = current_user::regrole and e.grantee <> d.defaclrole;
SQL

: > "$work/differences"
if ! BACKED_UP="$from/fingerprint.txt" RESTORED="$work/restored.txt" DIFFERENCES="$work/differences" \
  "${PSQL[@]}" --single-transaction -v restored="$work/restored.txt" -v fingerprint="$here/db-fingerprint.sql" -c 'set client_min_messages = warning' \
  -c 'create extension if not exists pgcrypto' -c 'create extension if not exists "uuid-ossp"' \
  -f "$work/no-default-rights.sql" -f "$work/accounts.sql" -f "$work/public.sql" -f "$from/account-triggers.sql" \
  -f "$from/default-rights.sql" -f - > /dev/null <<'SQL'
\o :restored
\i :fingerprint
\o
\! diff "$BACKED_UP" "$RESTORED" > "$DIFFERENCES"
\if :SHELL_ERROR
  do 'begin raise exception ''db-restore: not the same as the backup, so nothing was kept''; end';
\endif
SQL
then
  if [ ! -s "$work/differences" ]; then
    echo "db-restore: the backup could not be restored, so nothing was kept" >&2
    exit 1
  fi
  echo "db-restore: THE RESTORED DATABASE IS NOT THE SAME AS THE ONE BACKED UP, so nothing was kept" >&2
  # Names only: a definition may be long, and a hash says nothing to a reader.
  grep '^[<>]' "$work/differences" | awk -F'|' '{ sub(/^</, "only in the backup:  ", $1); sub(/^>/, "only in the restore: ", $1); print "  " $1 " " $2 }' | sort -u | head -40 >&2
  exit 1
fi
echo "db-restore OK - $(awk -F'|' '$1 == "rows" { t++; r += $3 } END { print r " rows in " t " tables" }' "$work/restored.txt"), $(grep -c '^constraint|' "$work/restored.txt") constraints, $(grep -c '^policy|' "$work/restored.txt") policies and $(grep -c '^trigger|' "$work/restored.txt") triggers, all the same as the backup"
