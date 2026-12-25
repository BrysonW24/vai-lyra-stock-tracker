#!/usr/bin/env bash
# trade-undo-order.sh - run by migrate-from-zero.sh after the migrations (153).
# Trades on one name are undone newest first, by the moment each was saved. Two sessions run at once here, as two
# requests do, because one session alone cannot show what an undo does while another trade is being saved.
#
# Every wait has an end (10 seconds), so a session that never arrives is a failure and never a hang.
set -euo pipefail

if [ -z "${DATABASE_URL:-}" ]; then
  echo "trade-undo-order: DATABASE_URL is required" >&2
  exit 2
fi

PSQL="psql $DATABASE_URL -X -q -v ON_ERROR_STOP=1"
ME='66666666-6666-4666-8666-666666666153'

$PSQL <<SQL
set client_min_messages = warning;
delete from public.user_trade_logs where user_id = '$ME';
delete from public.portfolio_positions where user_id = '$ME';
insert into auth.users (id, email) values ('$ME', 'trade-undo-order@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('$ME', 'trade-undo-order@example.test', 'Trade Undo Order') on conflict (id) do nothing;
update public.profiles set base_currency = 'USD' where id = '$ME';
insert into public.operator_profiles (user_id) values ('$ME') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 10000 where user_id = '$ME';
insert into public.stock_tickers (symbol, company_name) values ('UOTWO', 'Two sessions'), ('UOONE', 'One session') on conflict (symbol) do nothing;
-- Supabase grants table DML to authenticated; vanilla Postgres does not (see rls-tenant-fence.sql).
grant select, insert, update on public.portfolio_positions, public.user_trade_logs, public.operator_profiles to authenticated;
grant select on public.profiles, public.stock_tickers to authenticated;
SQL

# 1. A buy and a sale are each stamped when they are saved, later than the start of the request that carries them, and in
#    the order they were saved even when one request saves both.
$PSQL >/dev/null <<SQL
begin;
select set_config('request.jwt.claim.sub', '$ME', true);
set local role authenticated;
select pg_sleep(0.05);
select public.log_buy_trade('UOONE', 1000, 10, 100, 'form', null, 'USD', 0, date '2026-12-01');
select public.log_sell_trade('UOONE', 4, 100, 'form', null, 'USD', 0, date '2026-12-21');
do \$\$ declare bought timestamptz; sold timestamptz; begin
  select created_at into bought from public.user_trade_logs where user_id = auth.uid() and symbol = 'UOONE' and side = 'buy';
  select created_at into sold from public.user_trade_logs where user_id = auth.uid() and symbol = 'UOONE' and side = 'sell';
  if bought is null or bought <= now() then raise exception 'the buy is stamped %, and its request began %', bought, now(); end if;
  if sold is null or sold <= bought then raise exception 'the sale is stamped %, and the buy before it %', sold, bought; end if;
end \$\$;
commit;
SQL

# 2. An undo sent while a newer trade on the name is being saved waits for it, then is refused, and changes nothing.
FIRST=$($PSQL -t -A <<SQL | tail -1
select set_config('request.jwt.claim.sub', '$ME', false) \g /dev/null
set role authenticated;
select public.log_buy_trade('UOTWO', 1000, 10, 100, 'form', null, 'USD', 0, date '2026-12-01') ->> 'id';
SQL
)
if [ -z "$FIRST" ]; then
  echo "trade-undo-order: the first buy answered no id" >&2
  exit 1
fi

# The newer buy: saved but not finished, until the other session is seen waiting for it.
$PSQL >/dev/null <<SQL &
begin;
select set_config('request.jwt.claim.sub', '$ME', true);
set local role authenticated;
select public.log_buy_trade('UOTWO', 500, 5, 100, 'form', null, 'USD', 0, date '2026-12-02');
reset role;
select pg_advisory_xact_lock(153);
do \$\$ begin
  for i in 1..200 loop
    if exists (select 1 from pg_locks where not granted and locktype = 'transactionid' and transactionid = pg_current_xact_id()::xid) then
      return;
    end if;
    perform pg_sleep(0.05);
  end loop;
  raise exception 'the undo did not wait for the trade being saved';
end \$\$;
commit;
SQL
NEWER=$!

undo_status=0
$PSQL >/dev/null <<SQL || undo_status=$?
select set_config('request.jwt.claim.sub', '$ME', false);
do \$\$ begin
  for i in 1..200 loop
    if exists (select 1 from pg_locks where granted and locktype = 'advisory' and classid = 0 and objid = 153) then
      return;
    end if;
    perform pg_sleep(0.05);
  end loop;
  raise exception 'the newer trade never began';
end \$\$;
set role authenticated;
do \$\$ begin
  begin
    perform public.undo_trade_log('$FIRST');
  exception when raise_exception then
    if sqlerrm like 'Undo trades in reverse order%' then return; end if;
    raise;
  end;
  raise exception 'an older trade was undone while a newer one on the name was being saved';
end \$\$;
SQL
newer_status=0
wait "$NEWER" || newer_status=$?
if [ "$undo_status" -ne 0 ] || [ "$newer_status" -ne 0 ]; then
  echo "trade-undo-order: the two sessions did not end as they should (undo $undo_status, newer trade $newer_status)" >&2
  exit 1
fi

# 3. Both trades stand after the refusal. Undone newest first, they leave nothing held and the cash as it began.
$PSQL >/dev/null <<SQL
select set_config('request.jwt.claim.sub', '$ME', false);
set role authenticated;
do \$\$ declare held numeric; cash numeric; applied integer; begin
  select sum(quantity) into held from public.portfolio_positions where user_id = auth.uid() and symbol = 'UOTWO' and is_active;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  select count(*) into applied from public.user_trade_logs where user_id = auth.uid() and symbol = 'UOTWO' and status = 'applied';
  -- 10000, less 1000 and plus 400 on UOONE, less 1000 and 500 here.
  if held is distinct from 15 or cash <> 7900 or applied <> 2 then
    raise exception 'after the refusal: % held, % cash, % applied', held, cash, applied;
  end if;
end \$\$;
do \$\$ begin
  perform public.undo_trade_log((select id from public.user_trade_logs where user_id = auth.uid() and symbol = 'UOTWO' and status = 'applied' order by created_at desc limit 1));
end \$\$;
do \$\$ begin perform public.undo_trade_log('$FIRST'); end \$\$;
do \$\$ declare cash numeric; begin
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 9400 or exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'UOTWO' and is_active)
     or exists (select 1 from public.user_trade_logs where user_id = auth.uid() and symbol = 'UOTWO' and status <> 'undone') then
    raise exception 'after undoing both, newest first: cash %, or a holding or trade is still open', cash;
  end if;
end \$\$;
SQL
