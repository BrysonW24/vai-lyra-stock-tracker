-- trade-fee-day.sql - run by migrate-from-zero.sh after the migrations (093, board rows 396/502).
-- A chat buy with a fee and a day: the fee comes out of cash and joins the lot's fees, the day dates a new
-- lot or moves a held lot earlier only, a future day or negative fee is refused, and undo restores the
-- lot, its fee, its date and the cash exactly. Runs as `authenticated` with a JWT sub, where RLS applies.

set client_min_messages = warning;

delete from public.user_trade_logs where user_id = '44444444-4444-4444-4444-444444444444';
delete from public.portfolio_positions where user_id = '44444444-4444-4444-4444-444444444444';

insert into auth.users (id, email) values ('44444444-4444-4444-4444-444444444444', 'fee-day@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('44444444-4444-4444-4444-444444444444', 'fee-day@example.test', 'Fee Day') on conflict (id) do nothing;
insert into public.operator_profiles (user_id) values ('44444444-4444-4444-4444-444444444444') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 10000 where user_id = '44444444-4444-4444-4444-444444444444';
insert into public.stock_tickers (symbol, company_name) values ('FEEDAY', 'Fee and day test ticker') on conflict (symbol) do nothing;

-- Supabase grants table DML to `authenticated`; vanilla Postgres does not (see rls-tenant-fence.sql).
grant select, insert, update on public.portfolio_positions, public.user_trade_logs, public.operator_profiles to authenticated;
grant select on public.profiles, public.stock_tickers to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);

do $$
declare
  r jsonb;
  pos record;
  cash numeric;
  first_log uuid;
  second_log uuid;
begin
  -- A new lot: 5 at 120 = 600 notional, 9.50 fee, dated 2 Dec.
  r := public.log_buy_trade('FEEDAY', 600, 5, 120, 'chat', null, 'USD', 9.5, date '2026-12-02');
  first_log := (r->>'id')::uuid;
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active;
  if pos.brokerage_fee <> 9.5 or pos.purchase_date <> date '2026-12-02' or pos.quantity <> 5 then
    raise exception 'new lot did not keep the fee and day: fee %, date %, qty %', pos.brokerage_fee, pos.purchase_date, pos.quantity;
  end if;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 10000 - 600 - 9.5 then raise exception 'cash after fee is %, expected 9390.5', cash; end if;

  -- A second buy into the held lot with no date: the date stays, the fees add up.
  r := public.log_buy_trade('FEEDAY', 130, 1, 130, 'chat', null, 'USD', 5, null);
  second_log := (r->>'id')::uuid;
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active;
  if pos.brokerage_fee <> 14.5 or pos.purchase_date <> date '2026-12-02' then
    raise exception 'a held lot changed its date or lost a fee: fee %, date %', pos.brokerage_fee, pos.purchase_date;
  end if;

  -- Undo the second, then the first: the lot, fee, date and cash come back exactly.
  perform public.undo_trade_log(second_log);
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active;
  if pos.brokerage_fee <> 9.5 or pos.quantity <> 5 or pos.purchase_date <> date '2026-12-02' then
    raise exception 'undo of the second buy did not restore the lot: fee %, qty %, date %', pos.brokerage_fee, pos.quantity, pos.purchase_date;
  end if;
  perform public.undo_trade_log(first_log);
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 10000 then raise exception 'undo did not return the cash: %', cash; end if;
  if exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active) then
    raise exception 'undo of a lot opened by the trade left it active';
  end if;
end $$;

-- Time zone and a NULL starting fee.
do $$
declare
  r jsonb;
  fee numeric;
begin
  -- A reader ahead of UTC may type their own today: the function accepts up to the latest date on earth.
  perform public.log_buy_trade('FEEDAY', 100, 1, 100, 'chat', null, 'USD', 0, (now() at time zone 'Etc/GMT-14')::date);
  perform public.undo_trade_log((select id from public.user_trade_logs where user_id = auth.uid() order by created_at desc limit 1));
  -- A lot that had no fee (NULL) before a fee buy goes back to 0 on undo, not left carrying the fee.
  perform public.log_buy_trade('FEEDAY', 100, 1, 100, 'chat', null, 'USD', 0, null);
  update public.portfolio_positions set brokerage_fee = null where user_id = auth.uid() and symbol = 'FEEDAY' and is_active;
  r := public.log_buy_trade('FEEDAY', 100, 1, 100, 'chat', null, 'USD', 7, null);
  perform public.undo_trade_log((r->>'id')::uuid);
  select brokerage_fee into fee from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active;
  if fee is distinct from 0 then raise exception 'undo left fee % on a lot that had none', fee; end if;
  perform public.undo_trade_log((select id from public.user_trade_logs where user_id = auth.uid() and status = 'applied' order by created_at desc limit 1));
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
  -- Callers that send neither argument still work, dated today with no fee.
  perform public.log_buy_trade('FEEDAY', 100, 1, 100);
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'FEEDAY' and is_active and brokerage_fee = 0 and purchase_date = current_date) then
    raise exception 'the old call shape no longer behaves as before';
  end if;
end $$;

reset role;
delete from public.user_trade_logs where user_id = '44444444-4444-4444-4444-444444444444';
delete from public.portfolio_positions where user_id = '44444444-4444-4444-4444-444444444444';
