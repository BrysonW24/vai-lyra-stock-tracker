#!/usr/bin/env bash
# db-restore.sh - bring a scripts/db-backup.sh folder back into an EMPTY database, and prove it whole.
#
# The target must be a new project's database: the auth tables and the anon, authenticated and
# service_role roles exist, and Lyra's tables do not. It refuses a database that already has a table in
# the public schema or an account, so it can never write over a live one.
#
# The order matters: accounts first (every table hangs off them), then the public schema, then Lyra's
# sign-up trigger. With the trigger on before the accounts, each account would be given a second profile.
# It is one transaction: a backup that is cut short or does not fit leaves the target as empty as it was.
# At the end the fingerprint of the result is compared with the one taken at the backup, line by line,
# and any difference fails the run.
#
# Usage:  DATABASE_URL=postgres://... scripts/db-restore.sh <folder>
set -euo pipefail

from="${1:-}"
if [ -z "${DATABASE_URL:-}" ] || [ -z "$from" ]; then
  echo "db-restore: DATABASE_URL and a backup folder are required" >&2
  exit 2
fi
here="$(cd "$(dirname "$0")" && pwd)"
for part in accounts.dump public.dump account-triggers.sql fingerprint.txt; do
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

"${PSQL[@]}" --single-transaction -c 'set client_min_messages = warning' \
  -c 'create extension if not exists pgcrypto' -c 'create extension if not exists "uuid-ossp"' \
  -f "$work/accounts.sql" -f "$work/public.sql" -f "$from/account-triggers.sql" > /dev/null

"${PSQL[@]}" -f "$here/db-fingerprint.sql" > "$work/restored.txt"
if ! diff "$from/fingerprint.txt" "$work/restored.txt" > "$work/differences"; then
  echo "db-restore: THE RESTORED DATABASE IS NOT THE SAME AS THE ONE BACKED UP" >&2
  # Names only: a definition may be long, and a hash says nothing to a reader.
  grep '^[<>]' "$work/differences" | awk -F'|' '{ sub(/^</, "only in the backup:  ", $1); sub(/^>/, "only in the restore: ", $1); print "  " $1 " " $2 }' | sort -u | head -40 >&2
  exit 1
fi
echo "db-restore OK - $(awk -F'|' '$1 == "rows" { t++; r += $3 } END { print r " rows in " t " tables" }' "$work/restored.txt"), $(grep -c '^constraint|' "$work/restored.txt") constraints, $(grep -c '^policy|' "$work/restored.txt") policies and $(grep -c '^trigger|' "$work/restored.txt") triggers, all the same as the backup"
