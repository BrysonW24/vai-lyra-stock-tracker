#!/usr/bin/env bash
# db-backup.sh - copy Lyra's database into a folder that scripts/db-restore.sh can bring back.
#
# What a plain dump of the public schema would lose, and this keeps:
#   - the accounts (auth.users, auth.identities): nearly every table hangs off them;
#   - Lyra's own sign-up trigger, which sits on auth.users and so is not part of the public schema.
#     Without it a restored database looks whole and every new sign-up gets no profile;
#   - the rights a new table, function or sequence is given (default-rights.sql), for the next migration.
# Everything is read at one instant, so a sign-up during the copy cannot leave a row without its account.
#
# It only reads. It prints counts and sizes: never the address, a name or a value.
#
# THE FOLDER IS NOT ENCRYPTED. From a real database it holds email addresses, password hashes and
# holdings. Nothing in this repository runs it on Production, and its output must never reach a public
# log, an Actions artifact or this repository. The drill (scripts/restore-drill.sh) uses made-up rows.
#
# Usage:  DATABASE_URL=postgres://... scripts/db-backup.sh <empty folder>
# Needs:  psql and pg_dump no older than the server, and a session connection (not a transaction pooler).
set -euo pipefail

out="${1:-}"
if [ -z "${DATABASE_URL:-}" ] || [ -z "$out" ]; then
  echo "db-backup: DATABASE_URL and a folder are required" >&2
  exit 2
fi
here="$(cd "$(dirname "$0")" && pwd)"
umask 077
mkdir -p "$out"
if [ -n "$(ls -A "$out")" ]; then
  echo "db-backup: the folder is not empty, so nothing was written" >&2
  exit 2
fi

# One read-only transaction holds the instant open; both dumps and the fingerprint are taken inside it.
OUT="$out" FINGERPRINT="$here/db-fingerprint.sql" psql "$DATABASE_URL" -X -q -At -v ON_ERROR_STOP=1 <<'SQL'
\getenv out OUT
\getenv fingerprint FINGERPRINT
begin isolation level repeatable read read only;
select pg_export_snapshot() as snapshot \gset
\setenv SNAPSHOT :snapshot

-- The accounts: rows only. A new project already has the auth tables themselves.
\! pg_dump "$DATABASE_URL" --snapshot="$SNAPSHOT" --format=custom --data-only --table=auth.users --table=auth.identities --file="$OUT/accounts.dump"
\if :SHELL_ERROR
  do 'begin raise exception ''db-backup: the accounts could not be copied''; end';
\endif

\! pg_dump "$DATABASE_URL" --snapshot="$SNAPSHOT" --format=custom --schema=public --file="$OUT/public.dump"
\if :SHELL_ERROR
  do 'begin raise exception ''db-backup: the public schema could not be copied''; end';
\endif

\set triggers :out '/account-triggers.sql'
-- So that each function is written with its schema: a restore runs with a search path of its own.
set local search_path = pg_catalog;
\o :triggers
select pg_get_triggerdef(t.oid) || ';'
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
join pg_proc p on p.oid = t.tgfoid
join pg_namespace f on f.oid = p.pronamespace
where not t.tgisinternal and n.nspname = 'auth' and f.nspname = 'public'
order by t.tgname;

\set rights :out '/default-rights.sql'
\o :rights
select distinct format('alter default privileges in schema public grant %s on %s to %s%s;', e.privilege_type,
  case d.defaclobjtype when 'r' then 'tables' when 'S' then 'sequences' when 'f' then 'functions' when 'T' then 'types' end,
  case when e.grantee = 0 then 'public' else e.grantee::regrole::text end,
  case when e.is_grantable then ' with grant option' else '' end)
from pg_default_acl d join pg_namespace n on n.oid = d.defaclnamespace, aclexplode(d.defaclacl) e
where n.nspname = 'public' and e.grantee <> d.defaclrole
  and d.defaclrole in (select relowner from pg_class c where c.relnamespace = n.oid and c.relkind in ('r', 'p'))
order by 1;

\set facts :out '/fingerprint.txt'
\o :facts
\i :fingerprint
\o
commit;
SQL

rows=$(awk -F'|' '$1 == "rows" { tables++; total += $3 } END { print total " rows in " tables " tables" }' "$out/fingerprint.txt")
echo "db-backup OK - $rows, $(grep -c 'CREATE TRIGGER' "$out/account-triggers.sql" || true) account trigger(s), $(du -sk "$out" | cut -f1) KB, not encrypted"
