-- log-again-after-undo.sql - run by migrate-from-zero.sh after the migrations (139).
-- A reader who types the wrong share count, undoes the buy and logs it again on the same day at the same price is
-- saved, as often as they like: undo closes the holding and keeps its row, and a closed row holds nothing back. The
-- same for a holding removed and added again, by setup or by hand. Two OPEN holdings with one name, day and price are still
-- refused, and two real buys at one price on one day still make one holding with both buys in the log.
-- Runs as `authenticated` with a JWT sub, where row-level security applies.

set client_min_messages = warning;

delete from public.user_trade_logs where user_id = '66666666-6666-4666-8666-666666666139';
delete from public.portfolio_positions where user_id = '66666666-6666-4666-8666-666666666139';

insert into auth.users (id, email) values ('66666666-6666-4666-8666-666666666139', 'log-again@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('66666666-6666-4666-8666-666666666139', 'log-again@example.test', 'Log Again') on conflict (id) do nothing;
update public.profiles set base_currency = 'USD' where id = '66666666-6666-4666-8666-666666666139';
insert into public.operator_profiles (user_id) values ('66666666-6666-4666-8666-666666666139') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 10000 where user_id = '66666666-6666-4666-8666-666666666139';
insert into public.stock_tickers (symbol, company_name) values
  ('LAUNDO', 'Undone and logged again'), ('LATWICE', 'Two real buys'), ('LASETUP', 'Removed and added by setup'), ('LAOPEN', 'Two open holdings')
  on conflict (symbol) do nothing;

-- Supabase grants table DML to `authenticated`; vanilla Postgres does not (see rls-tenant-fence.sql).
grant select, insert, update on public.portfolio_positions, public.user_trade_logs, public.operator_profiles to authenticated;
grant select on public.profiles, public.stock_tickers to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '66666666-6666-4666-8666-666666666139', false);

-- Each step is its own statement (its own transaction), as separate requests are: undo compares created_at.
create temp table la_ids (tag text primary key, id uuid);
grant all on la_ids to authenticated;
create or replace function pg_temp.cash() returns numeric
language sql as $$ select cash_available from public.operator_profiles where user_id = auth.uid() $$;

-- 1. The wrong count (50), undone, then the right one (5), same day and price.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('LAUNDO', 5000, 50, 100, 'form', null, 'USD', 0, date '2026-12-21');
  insert into la_ids values ('wrong', (r->>'id')::uuid);
end $$;
do $$ begin perform public.undo_trade_log((select id from la_ids where tag = 'wrong')); end $$;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('LAUNDO', 500, 5, 100, 'form', null, 'USD', 0, date '2026-12-21');
  insert into la_ids values ('right', (r->>'id')::uuid);
end $$;
do $$ declare shut record; pos record; begin
  select count(*) as n, min(quantity) as quantity into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'LAUNDO' and is_active;
  if pos.n <> 1 or pos.quantity <> 5 then raise exception 'logged again: % open holdings with % shares, expected one with 5', pos.n, pos.quantity; end if;
  select count(*) as n, min(quantity) as quantity into shut from public.portfolio_positions where user_id = auth.uid() and symbol = 'LAUNDO' and not is_active;
  if shut.n <> 1 or shut.quantity <> 50 then raise exception 'the undone holding was not kept as it was: % closed, % shares', shut.n, shut.quantity; end if;
  if pg_temp.cash() <> 9500 then raise exception 'cash is %, expected 9500', pg_temp.cash(); end if;
end $$;

-- And again: undone a second time, the cash is whole, and a third log is saved too.
do $$ begin perform public.undo_trade_log((select id from la_ids where tag = 'right')); end $$;
do $$ begin
  if pg_temp.cash() <> 10000 then raise exception 'cash after the second undo is %, expected 10000', pg_temp.cash(); end if;
  perform public.log_buy_trade('LAUNDO', 600, 6, 100, 'form', null, 'USD', 0, date '2026-12-21');
end $$;

-- 2. Two real buys at one price on one day: one holding with both, and both in the log. Undo takes off only the last.
do $$ begin perform public.log_buy_trade('LATWICE', 300, 3, 100, 'form', null, 'USD', 0, date '2026-12-21'); end $$;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('LATWICE', 400, 4, 100, 'form', null, 'USD', 0, date '2026-12-21');
  insert into la_ids values ('twice', (r->>'id')::uuid);
end $$;
do $$ declare pos record; logs integer; begin
  select count(*) as n, sum(quantity) as quantity into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'LATWICE' and is_active;
  select count(*) into logs from public.user_trade_logs where user_id = auth.uid() and symbol = 'LATWICE' and status = 'applied';
  if pos.n <> 1 or pos.quantity <> 7 or logs <> 2 then raise exception 'two buys: % holdings, % shares, % logged', pos.n, pos.quantity, logs; end if;
end $$;
do $$ declare left_over numeric; begin
  perform public.undo_trade_log((select id from la_ids where tag = 'twice'));
  select quantity into left_over from public.portfolio_positions where user_id = auth.uid() and symbol = 'LATWICE' and is_active;
  if left_over <> 3 then raise exception 'undo of the second buy left % shares, expected 3', left_over; end if;
end $$;

-- 3. A holding removed, then added again by setup with the same day and price.
do $$ begin perform public.add_holdings_if_absent('[{"symbol":"LASETUP","quantity":2,"average_buy_price":50,"purchase_date":"2026-12-01"}]'::jsonb); end $$;
do $$ begin update public.portfolio_positions set is_active = false where user_id = auth.uid() and symbol = 'LASETUP'; end $$;
do $$ declare r jsonb; begin
  r := public.add_holdings_if_absent('[{"symbol":"LASETUP","quantity":2,"average_buy_price":50,"purchase_date":"2026-12-01"}]'::jsonb);
  if (r->>'inserted')::integer <> 1 then raise exception 'setup did not add a removed holding again: %', r; end if;
end $$;

-- 4. Two OPEN holdings with one name, day and price are still refused, added or brought back.
do $$ begin
  insert into public.portfolio_positions (user_id, symbol, quantity, average_buy_price, purchase_date, is_active)
    values (auth.uid(), 'LAOPEN', 1, 10, '2026-12-01', true), (auth.uid(), 'LAOPEN', 9, 10, '2026-12-01', false);
end $$;
do $$ begin
  begin
    insert into public.portfolio_positions (user_id, symbol, quantity, average_buy_price, purchase_date, is_active) values (auth.uid(), 'LAOPEN', 2, 10, '2026-12-01', true);
  exception when unique_violation then return;
  end;
  raise exception 'a second open holding with the same name, day and price was saved';
end $$;
do $$ begin
  begin
    update public.portfolio_positions set is_active = true where user_id = auth.uid() and symbol = 'LAOPEN' and not is_active;
  exception when unique_violation then return;
  end;
  raise exception 'a closed holding came back beside an open one with the same name, day and price';
end $$;

reset role;
