-- buy-keeps-unknown-cost.sql - run by migrate-from-zero.sh after the migrations (155).
-- A buy into shares held with no cost saved (empty or 0) makes no cost up, by either buy function. The trade keeps its
-- own price, the shares, fee and cash move as before, and undo puts the holding back. A holding with a cost still averages.
-- Runs as `authenticated` with a JWT sub, where RLS applies.

set client_min_messages = warning;

insert into auth.users (id, email) values ('55555555-1550-4555-8555-555555555555', 'cost-unknown@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('55555555-1550-4555-8555-555555555555', 'cost-unknown@example.test', 'Cost Unknown') on conflict (id) do nothing;
update public.profiles set base_currency = 'USD' where id = '55555555-1550-4555-8555-555555555555';
insert into public.operator_profiles (user_id) values ('55555555-1550-4555-8555-555555555555') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 10000 where user_id = '55555555-1550-4555-8555-555555555555';
insert into public.stock_tickers (symbol, company_name) values
  ('COSTNONE', 'Held with an empty cost'), ('COSTZERO', 'Held with a cost of 0'), ('COSTHAD', 'Held with a cost'), ('COSTGONE', 'Held with no shares')
  on conflict (symbol) do nothing;
insert into public.portfolio_positions (user_id, symbol, quantity, average_buy_price, brokerage_fee, currency, is_active) values
  ('55555555-1550-4555-8555-555555555555', 'COSTNONE', 10, null, 0, 'USD', true),
  ('55555555-1550-4555-8555-555555555555', 'COSTZERO', 10, 0, 0, 'USD', true),
  ('55555555-1550-4555-8555-555555555555', 'COSTHAD', 10, 30, 0, 'USD', true),
  ('55555555-1550-4555-8555-555555555555', 'COSTGONE', 0, null, 0, 'USD', true);

grant select, insert, update on public.portfolio_positions, public.user_trade_logs, public.operator_profiles to authenticated;
grant select on public.profiles, public.stock_tickers to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '55555555-1550-4555-8555-555555555555', false);

create temp table cu_ids (tag text primary key, id uuid);
grant all on cu_ids to authenticated;

-- 10 held with an empty cost, then 10 bought at 50 with a fee of 5: 20 held, still no cost. It used to read 50 for all 20.
do $$
declare r jsonb; pos record; log record; cash numeric;
begin
  r := public.log_buy_trade('COSTNONE', 500, 10, 50, 'form', null, 'USD', 5);
  insert into cu_ids values ('none', (r->>'id')::uuid);
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'COSTNONE' and is_active;
  if pos.quantity <> 20 or pos.average_buy_price is not null or pos.brokerage_fee <> 5 then
    raise exception 'empty cost: qty %, avg %, fee %', pos.quantity, pos.average_buy_price, pos.brokerage_fee;
  end if;
  select * into log from public.user_trade_logs where id = (r->>'id')::uuid;
  if log.fill_price <> 50 or log.quantity_delta <> 10 or log.notional_value <> 500 or log.fee <> 5
     or log.previous_average_buy_price is not null or log.after_average_buy_price is not null or log.after_quantity <> 20 then
    raise exception 'the trade lost its own figures: %', to_jsonb(log);
  end if;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 9495 then raise exception 'cash after the buy: %', cash; end if;
end $$;

-- The same with a cost of 0, through the buy whose day is not known (138). It used to read 25 for all 20.
do $$
declare r jsonb; pos record;
begin
  r := public.log_buy_trade_day_unknown('COSTZERO', 500, 10, 50, 'form', null, 'USD', 0);
  insert into cu_ids values ('zero', (r->>'id')::uuid);
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'COSTZERO' and is_active;
  if pos.quantity <> 20 or pos.average_buy_price is distinct from 0 then
    raise exception 'cost of 0: qty %, avg %', pos.quantity, pos.average_buy_price;
  end if;
end $$;

-- Undo both: 10 shares each with the cost they had, and all the cash back.
do $$
declare cash numeric;
begin
  perform public.undo_trade_log((select id from cu_ids where tag = 'none'));
  perform public.undo_trade_log((select id from cu_ids where tag = 'zero'));
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'COSTNONE' and is_active and quantity = 10 and average_buy_price is null and brokerage_fee = 0) then
    raise exception 'undo did not put the holding with an empty cost back';
  end if;
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'COSTZERO' and is_active and quantity = 10 and average_buy_price = 0) then
    raise exception 'undo did not put the holding with a cost of 0 back';
  end if;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 10000 then raise exception 'cash after undo: %', cash; end if;
end $$;

-- What did not change: 10 at 30 and 10 at 50 average 40, and a holding of no shares takes the price of the buy.
do $$
begin
  perform public.log_buy_trade('COSTHAD', 500, 10, 50, 'form', null, 'USD', 0);
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'COSTHAD' and is_active and quantity = 20 and average_buy_price = 40) then
    raise exception 'a holding with a cost no longer averages';
  end if;
  perform public.log_buy_trade('COSTGONE', 500, 10, 50, 'form', null, 'USD', 0);
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'COSTGONE' and is_active and quantity = 10 and average_buy_price = 50) then
    raise exception 'a holding of no shares did not take the price of the buy';
  end if;
end $$;

reset role;
