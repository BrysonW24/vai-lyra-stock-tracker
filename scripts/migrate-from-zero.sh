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
# scripts/supabase-shim.sql stands in for the managed-Supabase surface the migrations assume
# (auth schema, auth.uid(), anon/authenticated roles).

set -euo pipefail

if [ -z "${DATABASE_URL:-}" ]; then
  echo "migrate-from-zero: DATABASE_URL is required" >&2
  exit 2
fi

PSQL="psql $DATABASE_URL -q -v ON_ERROR_STOP=1"

echo "migrate-from-zero: shimming the Supabase surface (auth schema, roles, extensions)"
$PSQL -f scripts/supabase-shim.sql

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
echo "migrate-from-zero: asserting a buy whose day is not known saves none, and undo restores it (scripts/trade-day-unknown.sql)"
$PSQL -f scripts/trade-day-unknown.sql
echo "migrate-from-zero: asserting a buy into shares with no cost saved makes none up, and undo restores it (scripts/buy-keeps-unknown-cost.sql)"
$PSQL -f scripts/buy-keeps-unknown-cost.sql
echo "migrate-from-zero: asserting undo keeps a lot the reader changed since the buy (scripts/undo-keeps-account-changes.sql)"
$PSQL -f scripts/undo-keeps-account-changes.sql
echo "migrate-from-zero: asserting a buy undone and logged again is saved, and two open holdings alike are not (scripts/log-again-after-undo.sql)"
$PSQL -f scripts/log-again-after-undo.sql
echo "migrate-from-zero: asserting a sale takes shares off and adds cash, never more than held, and its undo puts both back (scripts/log-a-sale.sql)"
$PSQL -f scripts/log-a-sale.sql
echo "migrate-from-zero: asserting trades are undone newest first, with another trade being saved at the same moment (scripts/trade-undo-order.sh)"
bash scripts/trade-undo-order.sh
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
echo "migrate-from-zero: asserting a sale saved twice counts once and only its owner can read it (scripts/sold-lots.sql)"
$PSQL -f scripts/sold-lots.sql
echo "migrate-from-zero: asserting a goal plan is its owner's alone and moves with the Money goal figure (scripts/account-goals-owner-only.sql)"
$PSQL -f scripts/account-goals-owner-only.sql
echo "migrate-from-zero: asserting a monthly history is its owner's alone (scripts/account-deposits-owner-only.sql)"
$PSQL -f scripts/account-deposits-owner-only.sql
echo "migrate-from-zero: asserting a reader's own limit is theirs alone (scripts/account-fall-limits-owner-only.sql)"
$PSQL -f scripts/account-fall-limits-owner-only.sql
echo "migrate-from-zero: asserting a pretend trade is saved once, whole, and only by its owner (scripts/paper-trade-ideas-owner-only.sql)"
$PSQL -f scripts/paper-trade-ideas-owner-only.sql

tables=$($PSQL -t -A -c "select count(*) from information_schema.tables where table_schema = 'public'")
echo ""
echo "migrate-from-zero OK - $count migrations + reconcile applied cleanly; RLS fence proven; $tables public tables built from zero"
