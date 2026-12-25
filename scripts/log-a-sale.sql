-- log-a-sale.sql - run by migrate-from-zero.sh after the migrations (149).
-- A sale a signed-in person says they made: the shares come off their open holding and the money (less a fee) goes
-- into their available cash, never more than held. Its own undo puts both back, in order, and the buy undo refuses a
-- sale's row. Creating a function does not run its body, so every path of log_sell_trade and undo_sell_trade is
-- called here. Runs as `authenticated` with a JWT sub, where row-level security applies.

set client_min_messages = warning;

delete from public.user_trade_logs where user_id = '66666666-6666-4666-8666-666666666149';
delete from public.portfolio_positions where user_id = '66666666-6666-4666-8666-666666666149';

insert into auth.users (id, email) values ('66666666-6666-4666-8666-666666666149', 'log-a-sale@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('66666666-6666-4666-8666-666666666149', 'log-a-sale@example.test', 'Log A Sale') on conflict (id) do nothing;
update public.profiles set base_currency = 'USD' where id = '66666666-6666-4666-8666-666666666149';
insert into public.operator_profiles (user_id) values ('66666666-6666-4666-8666-666666666149') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 10000 where user_id = '66666666-6666-4666-8666-666666666149';
insert into public.stock_tickers (symbol, company_name) values
  ('SAPART', 'Part sale'), ('SAFULL', 'Full sale'), ('SANONE', 'Not held'), ('SATWO', 'Two open lots'), ('SAAGAIN', 'Bought again')
  on conflict (symbol) do nothing;

-- Supabase grants table DML to `authenticated`; vanilla Postgres does not (see rls-tenant-fence.sql).
grant select, insert, update on public.portfolio_positions, public.user_trade_logs, public.operator_profiles to authenticated;
grant select on public.profiles, public.stock_tickers to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '66666666-6666-4666-8666-666666666149', false);

-- Each step is its own statement (its own transaction), as separate requests are: undo compares created_at.
create temp table sale_ids (tag text primary key, id uuid);
grant all on sale_ids to authenticated;
create or replace function pg_temp.cash() returns numeric
language sql as $$ select cash_available from public.operator_profiles where user_id = auth.uid() $$;
create or replace function pg_temp.held(p_symbol text) returns numeric
language sql as $$ select coalesce(sum(quantity), 0) from public.portfolio_positions where user_id = auth.uid() and symbol = p_symbol and is_active $$;
create or replace function pg_temp.sale_id(p_tag text) returns uuid
language sql as $$ select id from sale_ids where tag = p_tag $$;

-- 1. A part sale: 4 of 10 at 150 with a 10 fee. Shares 6, cash up 590, the average and the buying fee untouched.
do $$ begin perform public.log_buy_trade('SAPART', 1000, 10, 100, 'form', null, 'USD', 5, date '2026-12-01'); end $$;
do $$ declare r jsonb; before numeric := pg_temp.cash(); pos record; log record; begin
  r := public.log_sell_trade('SAPART', 4, 150, 'form', null, 'USD', 10, date '2026-12-21');
  insert into sale_ids values ('part', (r->>'id')::uuid);
  select quantity, average_buy_price, brokerage_fee, purchase_date, is_active into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'SAPART';
  if pos.quantity <> 6 or pos.average_buy_price <> 100 or pos.brokerage_fee <> 5 or pos.purchase_date <> date '2026-12-01' or not pos.is_active then
    raise exception 'part sale left the holding as %', pos;
  end if;
  if pg_temp.cash() <> before + 590 then raise exception 'part sale: cash moved by %, expected 590', pg_temp.cash() - before; end if;
  select * into log from public.user_trade_logs where id = (r->>'id')::uuid;
  if log.side <> 'sell' or log.quantity_delta <> -4 or log.notional_value <> 600 or log.cash_delta <> 590 or log.fee <> 10
     or log.fill_price <> 150 or log.traded_on <> date '2026-12-21' or log.previous_quantity <> 10 or log.previous_average_buy_price <> 100
     or log.previous_brokerage_fee <> 5 or log.status <> 'applied' or log.after_quantity is not null then
    raise exception 'part sale wrote the wrong row: %', log;
  end if;
  if (r->>'sharesLeft')::numeric <> 6 or (r->>'cashAvailable')::numeric <> pg_temp.cash() then raise exception 'part sale answered %', r; end if;
end $$;

-- 2. The buy undo refuses a sale's row and changes nothing.
do $$ declare before numeric := pg_temp.cash(); begin
  begin
    perform public.undo_trade_log(pg_temp.sale_id('part'));
  exception when raise_exception then
    if pg_temp.cash() <> before or pg_temp.held('SAPART') <> 6 then raise exception 'the buy undo changed something on a sale row'; end if;
    return;
  end;
  raise exception 'the buy undo ran on a sale row';
end $$;

-- 3. More than held, a name not held, another currency, a day before the purchase, a day in the future, a price that is not a number: each refused, nothing changed.
do $$ declare before numeric := pg_temp.cash(); n integer := 0; logs integer; begin
  begin perform public.log_sell_trade('SAPART', 7, 150, 'form', null, 'USD', 0, date '2026-12-21'); exception when raise_exception then n := n + 1; end;
  begin perform public.log_sell_trade('SANONE', 1, 150, 'form', null, 'USD', 0, date '2026-12-21'); exception when raise_exception then n := n + 1; end;
  begin perform public.log_sell_trade('SAPART', 1, 150, 'form', null, 'AUD', 0, date '2026-12-21'); exception when raise_exception then n := n + 1; end;
  begin perform public.log_sell_trade('SAPART', 1, 150, 'form', null, null, 0, date '2026-12-21'); exception when raise_exception then n := n + 1; end;
  begin perform public.log_sell_trade('SAPART', 1, 150, 'form', null, 'USD', 0, date '2026-11-30'); exception when raise_exception then n := n + 1; end;
  begin perform public.log_sell_trade('SAPART', 1, 150, 'form', null, 'USD', 0, date '2999-01-01'); exception when raise_exception then n := n + 1; end;
  begin perform public.log_sell_trade('SAPART', 1, 150, 'form', null, 'USD', 200, date '2026-12-21'); exception when raise_exception then n := n + 1; end;
  begin perform public.log_sell_trade('SAPART', 0, 150, 'form', null, 'USD', 0, date '2026-12-21'); exception when raise_exception then n := n + 1; end;
  begin perform public.log_sell_trade('SAPART', 1, 'NaN'::numeric, 'form', null, 'USD', 0, date '2026-12-21'); exception when raise_exception then n := n + 1; end;
  if n <> 9 then raise exception 'only % of 9 bad sales were refused', n; end if;
  select count(*) into logs from public.user_trade_logs where user_id = auth.uid() and side = 'sell';
  if pg_temp.cash() <> before or pg_temp.held('SAPART') <> 6 or logs <> 1 then raise exception 'a refused sale changed something: cash %, held %, % sale rows', pg_temp.cash(), pg_temp.held('SAPART'), logs; end if;
end $$;

-- 4. Two open lots of one name: refused, because the sale could be from either.
do $$ begin
  insert into public.portfolio_positions (user_id, symbol, quantity, average_buy_price, purchase_date, is_active)
    values (auth.uid(), 'SATWO', 5, 10, '2026-11-01', true), (auth.uid(), 'SATWO', 5, 12, '2026-11-02', true);
end $$;
do $$ begin
  begin
    perform public.log_sell_trade('SATWO', 1, 20, 'form', null, 'USD', 0, date '2026-12-21');
  exception when raise_exception then
    if pg_temp.held('SATWO') <> 10 then raise exception 'a sale refused for two lots still took shares'; end if;
    return;
  end;
  raise exception 'a sale was taken off a name held in two open lots';
end $$;

-- 5. Undo behind a newer trade is refused; in order it works. The newer trade here is a buy.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('SAPART', 100, 1, 100, 'form', null, 'USD', 0, date '2026-12-21');
  insert into sale_ids values ('newer', (r->>'id')::uuid);
end $$;
do $$ begin
  begin
    perform public.undo_sell_trade(pg_temp.sale_id('part'));
  exception when raise_exception then
    if pg_temp.held('SAPART') <> 7 then raise exception 'an undo refused for order still moved shares'; end if;
    return;
  end;
  raise exception 'a sale was undone behind a newer trade on the name';
end $$;
do $$ begin perform public.undo_trade_log(pg_temp.sale_id('newer')); end $$;

-- 6. Undo is refused when the cash the sale added has been spent, and changes nothing.
do $$ declare kept numeric := pg_temp.cash(); begin
  update public.operator_profiles set cash_available = 100 where user_id = auth.uid();
  begin
    perform public.undo_sell_trade(pg_temp.sale_id('part'));
  exception when raise_exception then
    if pg_temp.held('SAPART') <> 6 or pg_temp.cash() <> 100 then raise exception 'an undo refused for short cash still changed something'; end if;
    update public.operator_profiles set cash_available = kept where user_id = auth.uid();
    return;
  end;
  raise exception 'a sale was undone with less cash than it added';
end $$;

-- 7. The part sale undone: 10 shares again, the 590 gone, the row marked undone, and not undoable twice.
do $$ declare before numeric := pg_temp.cash(); r jsonb; state text; begin
  r := public.undo_sell_trade(pg_temp.sale_id('part'));
  if pg_temp.held('SAPART') <> 10 or pg_temp.cash() <> before - 590 or r->>'note' is not null then
    raise exception 'undo of the part sale: held %, cash moved %, answered %', pg_temp.held('SAPART'), pg_temp.cash() - before, r;
  end if;
  select status into state from public.user_trade_logs where id = pg_temp.sale_id('part');
  if state <> 'undone' then raise exception 'the undone sale is marked %', state; end if;
end $$;
do $$ begin
  begin perform public.undo_sell_trade(pg_temp.sale_id('part')); exception when raise_exception then return; end;
  raise exception 'a sale was undone twice';
end $$;

-- 8. A part sale of a holding the person changed since: only the sale's shares go back, and the answer says so.
do $$ declare r jsonb; begin
  r := public.log_sell_trade('SAPART', 2, 150, 'form', null, 'USD', 0, date '2026-12-21');
  insert into sale_ids values ('changed', (r->>'id')::uuid);
end $$;
do $$ begin update public.portfolio_positions set quantity = 20 where user_id = auth.uid() and symbol = 'SAPART' and is_active; end $$;
do $$ declare r jsonb; begin
  r := public.undo_sell_trade(pg_temp.sale_id('changed'));
  if pg_temp.held('SAPART') <> 22 or r->>'note' is null then raise exception 'undo on a changed holding: held %, answered %', pg_temp.held('SAPART'), r; end if;
end $$;

-- 9. A full sale closes the holding and keeps its row; undo opens it again.
do $$ begin perform public.log_buy_trade('SAFULL', 500, 5, 100, 'form', null, 'USD', 0, date '2026-12-01'); end $$;
do $$ declare r jsonb; before numeric := pg_temp.cash(); pos record; begin
  r := public.log_sell_trade('SAFULL', 5, 120, 'form', null, 'USD', 0, date '2026-12-21');
  insert into sale_ids values ('full', (r->>'id')::uuid);
  select count(*) as n, min(quantity) as quantity, bool_or(is_active) as open into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'SAFULL';
  if pos.n <> 1 or pos.quantity <> 5 or pos.open then raise exception 'full sale left the holding as %', pos; end if;
  if pg_temp.cash() <> before + 600 or (r->>'sharesLeft')::numeric <> 0 then raise exception 'full sale: cash moved %, answered %', pg_temp.cash() - before, r; end if;
end $$;
do $$ declare before numeric := pg_temp.cash(); begin
  perform public.undo_sell_trade(pg_temp.sale_id('full'));
  if pg_temp.held('SAFULL') <> 5 or pg_temp.cash() <> before - 600 then raise exception 'undo of the full sale: held %, cash moved %', pg_temp.held('SAFULL'), pg_temp.cash() - before; end if;
end $$;

-- 10. Buy, sell all, buy again, then undo all three newest first: nothing is left open and the cash is as it began.
create temp table sale_start as select pg_temp.cash() as cash;
grant all on sale_start to authenticated;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('SAAGAIN', 30, 3, 10, 'form', null, 'USD', 0, date '2026-12-01');
  insert into sale_ids values ('again-buy-1', (r->>'id')::uuid);
end $$;
do $$ declare r jsonb; begin
  r := public.log_sell_trade('SAAGAIN', 3, 12, 'form', null, 'USD', 0, date '2026-12-21');
  insert into sale_ids values ('again-sale', (r->>'id')::uuid);
end $$;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('SAAGAIN', 20, 2, 10, 'form', null, 'USD', 0, date '2026-12-01');
  insert into sale_ids values ('again-buy-2', (r->>'id')::uuid);
  if pg_temp.held('SAAGAIN') <> 2 then raise exception 'bought again after selling all: % held, expected 2', pg_temp.held('SAAGAIN'); end if;
end $$;
-- The sale cannot go back while the new holding is open beside the closed one.
do $$ begin
  begin perform public.undo_sell_trade(pg_temp.sale_id('again-sale')); exception when raise_exception then return; end;
  raise exception 'a full sale was undone behind a newer buy';
end $$;
do $$ begin perform public.undo_trade_log(pg_temp.sale_id('again-buy-2')); end $$;
do $$ begin
  perform public.undo_sell_trade(pg_temp.sale_id('again-sale'));
  if pg_temp.held('SAAGAIN') <> 3 then raise exception 'the sale undone after the newer buy: % held, expected 3', pg_temp.held('SAAGAIN'); end if;
end $$;
do $$ begin perform public.undo_trade_log(pg_temp.sale_id('again-buy-1')); end $$;
do $$ begin
  if pg_temp.held('SAAGAIN') <> 0 then raise exception 'after undoing all three, % SAAGAIN is still open', pg_temp.held('SAAGAIN'); end if;
  if pg_temp.cash() <> (select cash from sale_start) then raise exception 'after undoing all three, cash is % and began at %', pg_temp.cash(), (select cash from sale_start); end if;
end $$;

-- 11. With no day given the database's own date is used, and a holding bought after that date refuses the sale.
do $$ begin
  update public.portfolio_positions set purchase_date = current_date + 1 where user_id = auth.uid() and symbol = 'SAFULL' and is_active;
  begin perform public.log_sell_trade('SAFULL', 1, 120, 'form', null, 'USD'); exception when raise_exception then return; end;
  raise exception 'a sale with no day was saved before the holding''s purchase day';
end $$;

reset role;
