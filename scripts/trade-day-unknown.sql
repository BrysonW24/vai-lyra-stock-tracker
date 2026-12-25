-- trade-day-unknown.sql - run by migrate-from-zero.sh after the migrations (138).
-- A buy whose day is not known: a new holding and its trade have no day, a holding with a day keeps it, the cash and fee
-- are log_buy_trade's own, undo puts everything back, a refusal saves nothing, and a plain buy is still dated today.
-- Runs as `authenticated` with a JWT sub, where RLS applies.

set client_min_messages = warning;

insert into auth.users (id, email) values ('55555555-1380-4555-8555-555555555555', 'day-unknown@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('55555555-1380-4555-8555-555555555555', 'day-unknown@example.test', 'Day Unknown') on conflict (id) do nothing;
update public.profiles set base_currency = 'USD' where id = '55555555-1380-4555-8555-555555555555';
insert into public.operator_profiles (user_id) values ('55555555-1380-4555-8555-555555555555') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 10000 where user_id = '55555555-1380-4555-8555-555555555555';
insert into public.stock_tickers (symbol, company_name) values
  ('DAYNEW', 'New holding, day not known'), ('DAYHAD', 'Held with a day'), ('DAYSAY', 'Plain buy')
  on conflict (symbol) do nothing;

grant select, insert, update on public.portfolio_positions, public.user_trade_logs, public.operator_profiles to authenticated;
grant select on public.profiles, public.stock_tickers to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '55555555-1380-4555-8555-555555555555', false);

create temp table du_ids (tag text primary key, id uuid);
grant all on du_ids to authenticated;

-- A new holding: no day on the holding or the trade, and the same cash and fee as any buy. 5 at 120, 9.50 fee.
do $$
declare r jsonb; pos record; log record; cash numeric;
begin
  r := public.log_buy_trade_day_unknown('DAYNEW', 600, 5, 120, 'form', null, 'USD', 9.5);
  insert into du_ids values ('new', (r->>'id')::uuid);
  if not (r ? 'tradedOn') or r->>'tradedOn' is not null then raise exception 'the answer names a day: %', r; end if;
  if (r->>'holdingHasDay')::boolean is distinct from false then raise exception 'a new holding with no day is said to have one: %', r; end if;
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'DAYNEW' and is_active;
  if pos.purchase_date is not null or pos.quantity <> 5 or pos.average_buy_price <> 120 or pos.brokerage_fee <> 9.5 then
    raise exception 'new holding: date %, qty %, avg %, fee %', pos.purchase_date, pos.quantity, pos.average_buy_price, pos.brokerage_fee;
  end if;
  select * into log from public.user_trade_logs where id = (r->>'id')::uuid;
  if log.traded_on is not null or log.after_purchase_date is not null or log.fee <> 9.5 or log.source <> 'form' then
    raise exception 'trade: day %, after %, fee %, source %', log.traded_on, log.after_purchase_date, log.fee, log.source;
  end if;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 9390.5 then raise exception 'cash after the buy: %', cash; end if;
end $$;

-- A second buy with a day, into the holding with none: the holding still has none (131), the trade keeps its own.
do $$
declare r jsonb;
begin
  r := public.log_buy_trade('DAYNEW', 130, 1, 130, 'form', null, 'USD', 0, date '2026-12-02');
  insert into du_ids values ('dated', (r->>'id')::uuid);
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'DAYNEW' and is_active and quantity = 6 and purchase_date is null) then
    raise exception 'a later dated buy gave its day to shares with none';
  end if;
end $$;

-- Undo both. The second leaves nothing held and all the cash back, with no "changed since" note.
do $$ begin perform public.undo_trade_log((select id from du_ids where tag = 'dated')); end $$;
do $$
declare cash numeric;
begin
  perform public.undo_trade_log((select id from du_ids where tag = 'new'));
  if exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'DAYNEW' and is_active) then
    raise exception 'undo left the holding behind';
  end if;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 10000 then raise exception 'cash after undo: %', cash; end if;
end $$;

-- A holding with a day keeps it, and undo puts it back exactly.
do $$ begin perform public.log_buy_trade('DAYHAD', 1000, 10, 100, 'form', null, 'USD', 0, date '2024-03-08'); end $$;
do $$
declare r jsonb;
begin
  r := public.log_buy_trade_day_unknown('DAYHAD', 220, 2, 110, 'form', null, 'USD', 0);
  insert into du_ids values ('had', (r->>'id')::uuid);
  if (r->>'holdingHasDay')::boolean is distinct from true then raise exception 'a holding that kept its day is said to have none: %', r; end if;
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'DAYHAD' and is_active and quantity = 12 and purchase_date = date '2024-03-08') then
    raise exception 'a buy with no day took the day off a holding that had one';
  end if;
  if not exists (select 1 from public.user_trade_logs where id = (r->>'id')::uuid and traded_on is null and after_purchase_date = date '2024-03-08') then
    raise exception 'the trade did not keep the holding''s own day beside its empty one';
  end if;
end $$;
do $$
begin
  perform public.undo_trade_log((select id from du_ids where tag = 'had'));
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'DAYHAD' and is_active and quantity = 10 and average_buy_price = 100 and purchase_date = date '2024-03-08') then
    raise exception 'undo did not put the holding with a day back';
  end if;
end $$;

-- Refused as log_buy_trade refuses, with nothing saved.
do $$
declare before int; refused boolean := false;
begin
  select count(*) into before from public.user_trade_logs where user_id = auth.uid();
  begin
    perform public.log_buy_trade_day_unknown('DAYNEW', 999999, 1, 999999, 'form', null, 'USD', 0);
  exception when others then
    refused := sqlerrm like 'Not enough available cash%';
  end;
  if not refused then raise exception 'a buy over the saved cash was not refused in the same words'; end if;
  if (select count(*) from public.user_trade_logs where user_id = auth.uid()) <> before
     or exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'DAYNEW' and is_active) then
    raise exception 'a refused buy was saved';
  end if;
end $$;

-- The function the live app calls is unchanged: a buy given no day is still dated today.
do $$
begin
  perform public.log_buy_trade('DAYSAY', 100, 1, 100, 'chat', null, 'USD', 0);
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'DAYSAY' and is_active and purchase_date = current_date)
     or not exists (select 1 from public.user_trade_logs where user_id = auth.uid() and symbol = 'DAYSAY' and traded_on = current_date) then
    raise exception 'a plain buy is no longer dated today';
  end if;
end $$;

reset role;
