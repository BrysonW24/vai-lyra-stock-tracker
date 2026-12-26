-- trade-fee-day.sql - run by migrate-from-zero.sh after the migrations (093 and 131, board rows 396/502).
-- A chat buy with a fee and a day: the fee comes out of cash and joins the lot's fees, the day dates a new
-- lot or moves a held lot earlier only, a held lot with no day keeps none, a future day or negative fee is refused, and undo restores the
-- lot, its fee, its date and the cash exactly. Runs as `authenticated` with a JWT sub, where RLS applies.

set client_min_messages = warning;

delete from public.user_trade_logs where user_id = '44444444-4444-4444-4444-444444444444';
delete from public.portfolio_positions where user_id = '44444444-4444-4444-4444-444444444444';

insert into auth.users (id, email) values ('44444444-4444-4444-4444-444444444444', 'fee-day@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('44444444-4444-4444-4444-444444444444', 'fee-day@example.test', 'Fee Day') on conflict (id) do nothing;
-- The account names its currency: since 116 there is no USD default (currency-not-guessed.sql covers none saved).
update public.profiles set base_currency = 'USD' where id = '44444444-4444-4444-4444-444444444444';
insert into public.operator_profiles (user_id) values ('44444444-4444-4444-4444-444444444444') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 10000 where user_id = '44444444-4444-4444-4444-444444444444';
insert into public.stock_tickers (symbol, company_name) values ('FEEDAY', 'Fee and day test ticker'), ('NODAY', 'No purchase day test ticker') on conflict (symbol) do nothing;

-- Supabase grants table DML to `authenticated`; vanilla Postgres does not (see rls-tenant-fence.sql).
grant select, insert, update on public.portfolio_positions, public.user_trade_logs, public.operator_profiles to authenticated;
grant select on public.profiles, public.stock_tickers to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);

-- The undo order guard compares created_at, the moment each trade was saved (153): every step below is its own
-- statement (its own transaction), the way separate requests are.
create temp table fd_ids (tag text primary key, id uuid);
grant all on fd_ids to authenticated;

-- A new lot: 5 at 120 = 600 notional, 9.50 fee, dated 2 Dec.
do $$
declare r jsonb; pos record; cash numeric;
begin
  r := public.log_buy_trade('FEEDAY', 600, 5, 120, 'chat', null, 'USD', 9.5, date '2026-12-02');
  insert into fd_ids values ('first', (r->>'id')::uuid);
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active;
  if pos.brokerage_fee <> 9.5 or pos.purchase_date <> date '2026-12-02' or pos.quantity <> 5 then
    raise exception 'new lot did not keep the fee and day: fee %, date %, qty %', pos.brokerage_fee, pos.purchase_date, pos.quantity;
  end if;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 10000 - 600 - 9.5 then raise exception 'cash after fee is %, expected 9390.5', cash; end if;
end $$;

-- A second buy into the held lot with no date: the date stays, the fees add up.
do $$
declare r jsonb; pos record;
begin
  r := public.log_buy_trade('FEEDAY', 130, 1, 130, 'chat', null, 'USD', 5, null);
  insert into fd_ids values ('second', (r->>'id')::uuid);
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active;
  if pos.brokerage_fee <> 14.5 or pos.purchase_date <> date '2026-12-02' then
    raise exception 'a held lot changed its date or lost a fee: fee %, date %', pos.brokerage_fee, pos.purchase_date;
  end if;
end $$;

-- Undo the second: the lot, fee and date come back exactly.
do $$
declare pos record;
begin
  perform public.undo_trade_log((select id from fd_ids where tag = 'second'));
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active;
  if pos.brokerage_fee <> 9.5 or pos.quantity <> 5 or pos.purchase_date <> date '2026-12-02' then
    raise exception 'undo of the second buy did not restore the lot: fee %, qty %, date %', pos.brokerage_fee, pos.quantity, pos.purchase_date;
  end if;
end $$;

-- Undo the first: the cash comes back and the lot the trade opened is closed.
do $$
declare cash numeric;
begin
  perform public.undo_trade_log((select id from fd_ids where tag = 'first'));
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 10000 then raise exception 'undo did not return the cash: %', cash; end if;
  if exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active) then
    raise exception 'undo of a lot opened by the trade left it active';
  end if;
end $$;

-- A reader ahead of UTC may type their own today: the function accepts up to the latest date on earth.
-- Bought at 101, not 100: undo closes this lot but keeps its row, and before 139 uq_portfolio_positions_lot
-- counted closed rows. The next step opens a lot dated the session's today at 100, and wherever the session's
-- day is the GMT+14 day (UTC from 00:00 to 10:00, Sydney nearly always, Kiritimati always) the two lots
-- had the same symbol, date and price, and the script failed on the index, not on anything it tests.
do $$
declare r jsonb; pos record;
begin
  r := public.log_buy_trade('FEEDAY', 101, 1, 101, 'chat', null, 'USD', 0, (now() at time zone 'Etc/GMT-14')::date);
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active;
  if pos.purchase_date <> (now() at time zone 'Etc/GMT-14')::date then
    raise exception 'the latest date on earth was not kept: %', pos.purchase_date;
  end if;
end $$;
do $$
begin
  perform public.undo_trade_log((select id from public.user_trade_logs where user_id = auth.uid() and status = 'applied' order by created_at desc limit 1));
end $$;

-- A lot that had no fee (NULL) before a fee buy goes back to 0 on undo, not left carrying the fee.
do $$
begin
  perform public.log_buy_trade('FEEDAY', 100, 1, 100, 'chat', null, 'USD', 0, null);
  update public.portfolio_positions set brokerage_fee = null where user_id = auth.uid() and symbol = 'FEEDAY' and is_active;
end $$;
do $$
declare r jsonb;
begin
  r := public.log_buy_trade('FEEDAY', 100, 1, 100, 'chat', null, 'USD', 7, null);
  insert into fd_ids values ('nullfee', (r->>'id')::uuid);
end $$;
do $$
declare fee numeric;
begin
  perform public.undo_trade_log((select id from fd_ids where tag = 'nullfee'));
  select brokerage_fee into fee from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active;
  if fee is distinct from 0 then raise exception 'undo left fee % on a lot that had none', fee; end if;
end $$;

-- Refusals.
do $$
begin
  begin
    perform public.log_buy_trade('FEEDAY', 100, 1, 100, 'chat', null, 'USD', 0, (now() at time zone 'Etc/GMT-14')::date + 1);
    raise exception 'a future-dated trade was accepted';
  exception when raise_exception then
    if sqlerrm like 'a future-dated%' then raise; end if;
  end;
  begin
    perform public.log_buy_trade('FEEDAY', 100, 1, 100, 'chat', null, 'USD', -1, null);
    raise exception 'a negative fee was accepted';
  exception when raise_exception then
    if sqlerrm like 'a negative%' then raise; end if;
  end;
  -- Callers that send neither a fee nor a day still work, dated today with no fee. (Since 116 the trade's
  -- currency must be named: currency-not-guessed.sql covers a call without one.)
  perform public.log_buy_trade('FEEDAY', 100, 1, 100, 'chat', null, 'USD');
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active and brokerage_fee = 0 and purchase_date = current_date) then
    raise exception 'the old call shape no longer behaves as before';
  end if;
end $$;

reset role;
delete from public.user_trade_logs where user_id = '44444444-4444-4444-4444-444444444444';
delete from public.portfolio_positions where user_id = '44444444-4444-4444-4444-444444444444';

-- A lot held with no purchase day keeps none through dated buys, early or late (131), and through their undo.
insert into public.portfolio_positions (user_id, symbol, quantity, average_buy_price, currency, purchase_date, is_active)
  values (auth.uid(), 'NODAY', 10, 100, 'USD', null, true);
do $$
declare r jsonb;
begin
  r := public.log_buy_trade('NODAY', 100, 1, 100, 'chat', null, 'USD', 0, date '2026-12-02');
  insert into fd_ids values ('noday', (r->>'id')::uuid);
end $$;
do $$
begin
  perform public.log_buy_trade('NODAY', 100, 1, 100, 'chat', null, 'USD', 0, date '2020-01-02');
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'NODAY' and is_active and quantity = 12 and purchase_date is null) then
    raise exception 'a dated buy gave its day to shares held with none';
  end if;
  if (select count(*) from public.user_trade_logs where user_id = auth.uid() and symbol = 'NODAY' and traded_on in (date '2026-12-02', date '2020-01-02') and after_purchase_date is null) <> 2 then
    raise exception 'the trade rows did not keep their own day beside a lot with none';
  end if;
end $$;
do $$
begin
  perform public.undo_trade_log((select id from public.user_trade_logs where user_id = auth.uid() and symbol = 'NODAY' and traded_on = date '2020-01-02'));
end $$;
do $$
begin
  perform public.undo_trade_log((select id from fd_ids where tag = 'noday'));
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'NODAY' and is_active and quantity = 10 and purchase_date is null) then
    raise exception 'undo did not leave the lot as it was, with no day';
  end if;
end $$;
