-- paper-trade-ideas-owner-only.sql - run by migrate-from-zero.sh after the migrations (134).
-- Proven on a database built from the migrations, as the `authenticated` role with a JWT sub, where row
-- access actually applies:
--   1. One save writes the trade, position, order line and idea. The same order again changes nothing.
--   2. A save that fails part way leaves nothing behind.
--   3. A signed-in account cannot write a price, score, status, index or result, nor change a row.
--   4. One account cannot save into, read, add to or remove another's.
--   5. A caller with no account cannot save or read. Only signed-in accounts can call the function.
--   6. Trades saved before 134 have no order id and never count as repeats. An idea goes with its trade.
--   7. Deleting the whole account removes its trades and ideas, and leaves another person's alone.
-- Fixtures use fixed UUIDs of their own, so they never collide with another script's rows.

set client_min_messages = warning;

delete from public.profiles where id in ('13400000-0000-4000-8000-00000000000a', '13400000-0000-4000-8000-00000000000b');
delete from auth.users where id in ('13400000-0000-4000-8000-00000000000a', '13400000-0000-4000-8000-00000000000b');
insert into auth.users (id, email) values
  ('13400000-0000-4000-8000-00000000000a', 'idea-a@example.test'),
  ('13400000-0000-4000-8000-00000000000b', 'idea-b@example.test')
on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values
  ('13400000-0000-4000-8000-00000000000a', 'idea-a@example.test', 'Idea A'),
  ('13400000-0000-4000-8000-00000000000b', 'idea-b@example.test', 'Idea B')
on conflict (id) do nothing;
insert into public.paper_accounts (id, user_id, name) values
  ('13400000-0000-4000-8000-0000000000aa', '13400000-0000-4000-8000-00000000000a', 'Practice A'),
  ('13400000-0000-4000-8000-0000000000bb', '13400000-0000-4000-8000-00000000000b', 'Practice B');
-- Two trades from before 134.
insert into public.paper_trades (user_id, paper_account_id, symbol, quantity, entry_price) values
  ('13400000-0000-4000-8000-00000000000a', '13400000-0000-4000-8000-0000000000aa', 'OLD', 1, 5),
  ('13400000-0000-4000-8000-00000000000a', '13400000-0000-4000-8000-0000000000aa', 'OLD', 1, 5);

-- What Supabase grants a signed-in account on every public table; the plain database here has to be told.
-- The ideas table is not in this list: 134 sets its own, narrower rights.
grant select on public.paper_accounts to authenticated;
grant select, insert, update, delete on public.paper_trades, public.paper_positions, public.paper_orders to authenticated;

set role authenticated;

-- B saves first, with the same order id A will use.
select set_config('request.jwt.claim.sub', '13400000-0000-4000-8000-00000000000b', false);
select * from public.save_paper_fill('13400000-0000-4000-8000-0000000000bb', 'order-1', 'TST', 7, 20, 1, 0, 'idea', null, null, null,
  '{"came_from": "radar", "reason": "B''s own words"}');

select set_config('request.jwt.claim.sub', '13400000-0000-4000-8000-00000000000a', false);

-- 1. Together, and once.
do $$ declare a record; b record; p record; i record; n int; begin
  select * into a from public.save_paper_fill('13400000-0000-4000-8000-0000000000aa', 'order-1', 'TST', 2, 10, 1, 0, 'idea', null, null, null,
    '{"came_from": "stock_page", "reason": "  Sales are growing  ", "stop_price": 9, "target_price": 13.5}');
  if a.already_saved or a.saved_trade_id is null then raise exception 'save: a first save said it was a repeat'; end if;
  select * into b from public.save_paper_fill('13400000-0000-4000-8000-0000000000aa', 'order-1', 'TST', 2, 10, 1, 0, 'idea', null, null, null,
    '{"came_from": "stock_page"}');
  if not b.already_saved or b.saved_trade_id is distinct from a.saved_trade_id then raise exception 'save: a repeat was not answered with the first trade'; end if;
  select count(*) into n from public.paper_trades where symbol = 'TST';
  if n <> 1 then raise exception 'save: % trades, expected 1', n; end if;
  select count(*) into n from public.paper_orders where symbol = 'TST';
  if n <> 1 then raise exception 'save: % order lines, expected 1', n; end if;
  -- A second order the same day is a second buy, averaged in. This one has no idea.
  perform public.save_paper_fill('13400000-0000-4000-8000-0000000000aa', 'order-2', 'TST', 2, 20, 1, 0, 'idea', null, null, null);
  select * into p from public.paper_positions where symbol = 'TST';
  if p.quantity <> 4 or p.average_price <> 15 then raise exception 'save: position is % at %, expected 4 at 15', p.quantity, p.average_price; end if;
  select count(*) into n from public.paper_trade_ideas;
  if n <> 1 then raise exception 'save: % ideas, expected 1', n; end if;
  select * into i from public.paper_trade_ideas;
  if i.reason <> 'Sales are growing' or i.stop_price <> 9 or i.target_price <> 13.5 then raise exception 'save: the idea was not kept as given'; end if;
  if i.entry_price is not null or i.score_at_entry is not null or i.return_5d is not null then raise exception 'save: a figure of Lyra''s was filled in'; end if;
  -- Sold down to nothing, then bought again: the old average is not carried over.
  update public.paper_positions set quantity = 0 where symbol = 'TST';
  perform public.save_paper_fill('13400000-0000-4000-8000-0000000000aa', 'order-3', 'TST', 1, 30, 1, 0, 'idea', null, null, null);
  select * into p from public.paper_positions where symbol = 'TST';
  if p.quantity <> 1 or p.average_price <> 30 then raise exception 'save: buying again gave % at %, expected 1 at 30', p.quantity, p.average_price; end if;
end $$;

-- 2. All or nothing.
do $$ declare bad record; n int; begin
  for bad in
    select * from (values
      ('an idea from nowhere', 'bad-1', 1, 10, '{"came_from": "somewhere"}'),
      ('an idea with no source', 'bad-2', 1, 10, '{"reason": "why"}'),
      ('a reason over 300 letters', 'bad-3', 1, 10, json_build_object('came_from', 'ask', 'reason', repeat('a', 301))::text),
      ('a stop of nothing', 'bad-4', 1, 10, '{"came_from": "ask", "stop_price": 0}'),
      ('no quantity', 'bad-5', 0, 10, null),
      ('no price', 'bad-6', 1, 0, null),
      ('no order id', ' ', 1, 10, null)
    ) as t(what, order_id, quantity, price, idea)
  loop
    begin
      perform public.save_paper_fill('13400000-0000-4000-8000-0000000000aa', bad.order_id, 'BAD', bad.quantity, bad.price, 0, 0, 'idea', null, null, null, bad.idea::jsonb);
    exception when check_violation or not_null_violation or invalid_parameter_value then
      continue;
    end;
    raise exception 'refusals: the save took %', bad.what;
  end loop;
  select (select count(*) from public.paper_trades where symbol = 'BAD') + (select count(*) from public.paper_positions where symbol = 'BAD')
    + (select count(*) from public.paper_orders where symbol = 'BAD') + (select count(*) from public.paper_trade_ideas where symbol = 'BAD') into n;
  if n <> 0 then raise exception 'a refused save left % rows behind', n; end if;
end $$;

-- 3. Lyra's own columns, and a row once written.
do $$ declare col text; mine uuid; begin
  select id into mine from public.paper_trades where source_order_id = 'order-2';
  foreach col in array array['currency', 'entry_price', 'score_at_entry', 'status_at_entry', 'index_symbol', 'index_entry_price', 'return_5d', 'return_20d',
    'return_60d', 'index_return_5d', 'index_return_20d', 'index_return_60d', 'results_updated_at', 'bought_at',
    'index_exit_price', 'stop_reached_on', 'target_reached_on', 'levels_checked_to'] loop
    begin
      execute format('insert into public.paper_trade_ideas (paper_trade_id, user_id, symbol, came_from, %I) values (%L, auth.uid(), ''TST'', ''ask'', null)', col, mine);
      raise exception 'rights: a signed-in account can write %', col;
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    update public.paper_trade_ideas set reason = 'changed later';
    raise exception 'rights: a signed-in account can change an idea';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4. Another account's.
do $$ declare n int; theirs uuid; begin
  begin
    perform public.save_paper_fill('13400000-0000-4000-8000-0000000000bb', 'order-9', 'TST', 1, 10, 0, 0, 'idea', null, null, null);
    raise exception 'fence: A saved into B''s practice account';
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.paper_trade_ideas where user_id <> auth.uid();
  if n <> 0 then raise exception 'fence: A can read B''s ideas'; end if;
  delete from public.paper_trade_ideas where user_id = '13400000-0000-4000-8000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'fence: A removed % of B''s ideas', n; end if;
end $$;
reset role;
select set_config('lyra_test.theirs', (select id::text from public.paper_trades where user_id = '13400000-0000-4000-8000-00000000000b'), false);
delete from public.paper_trade_ideas where user_id = '13400000-0000-4000-8000-00000000000b';
set role authenticated;
do $$ begin
  insert into public.paper_trade_ideas (paper_trade_id, user_id, symbol, came_from) values (current_setting('lyra_test.theirs')::uuid, auth.uid(), 'TST', 'ask');
  raise exception 'fence: A put an idea on B''s trade';
exception when insufficient_privilege then null;
end $$;

-- 5. No account.
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if exists (select 1 from public.paper_trade_ideas) then raise exception 'no account: ideas can be read'; end if;
  begin
    perform public.save_paper_fill('13400000-0000-4000-8000-0000000000aa', 'order-9', 'TST', 1, 10, 0, 0, 'idea', null, null, null);
    raise exception 'no account: a trade was saved';
  exception when invalid_authorization_specification then null;
  end;
end $$;
reset role;
do $$ declare fn regprocedure; begin
  select p.oid::regprocedure into strict fn from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = 'save_paper_fill';
  if has_function_privilege('anon', fn, 'execute') then raise exception 'save_paper_fill can be called with no account'; end if;
  if (select prosecdef from pg_proc where oid = fn) then raise exception 'save_paper_fill runs with raised rights'; end if;
  if has_table_privilege('anon', 'public.paper_trade_ideas', 'select') then raise exception 'ideas can be read with no account'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.paper_trade_ideas'::regclass) then
    raise exception 'paper_trade_ideas has row level security switched off';
  end if;
end $$;

-- 6. The server's side, earlier trades, and what goes when.
set role service_role;
update public.paper_trade_ideas set entry_price = 10, score_at_entry = 71, index_symbol = 'QQQ', return_5d = 2 where user_id = '13400000-0000-4000-8000-00000000000a';
do $$ begin
  update public.paper_trade_ideas set index_return_5d = 1 where user_id = '13400000-0000-4000-8000-00000000000a';
  raise exception 'an index return was kept with no index price';
exception when check_violation then null;
end $$;
-- A price at the sale needs one at the buy, and a level is marked only if there is one and its day was checked.
do $$ declare
  mine constant uuid := '13400000-0000-4000-8000-00000000000a';
  bad text;
begin
  update public.paper_trade_ideas set stop_price = 8, target_price = null where user_id = mine;
  foreach bad in array array['index_exit_price = 400', 'stop_reached_on = date ''2026-12-28''',
    'stop_reached_on = date ''2026-12-29'', levels_checked_to = date ''2026-12-28''',
    'target_reached_on = date ''2026-12-28'', levels_checked_to = date ''2026-12-28'''] loop
    begin
      execute format('update public.paper_trade_ideas set %s where user_id = %L', bad, mine);
      raise exception 'this was kept: %', bad;
    exception when check_violation then null;
    end;
  end loop;
  update public.paper_trade_ideas set index_entry_price = 400, index_exit_price = 410, stop_reached_on = date '2026-12-28', levels_checked_to = date '2026-12-29' where user_id = mine;
  if not found then raise exception 'the server could not mark a stop'; end if;
end $$;
reset role;
do $$ declare n int; begin
  select count(*) into n from public.paper_trades where user_id = '13400000-0000-4000-8000-00000000000a' and source_order_id is null;
  if n <> 2 then raise exception 'earlier trades: % left, expected 2', n; end if;
  select count(*) into n from public.paper_trade_ideas where user_id = '13400000-0000-4000-8000-00000000000a' and return_5d = 2;
  if n <> 1 then raise exception 'the server could not fill in a result'; end if;
  delete from public.paper_trades where user_id = '13400000-0000-4000-8000-00000000000a' and source_order_id = 'order-1';
  if exists (select 1 from public.paper_trade_ideas where user_id = '13400000-0000-4000-8000-00000000000a') then raise exception 'an idea outlived its trade'; end if;
end $$;

-- 7. As the app does it: the sign-in record goes, and the database clears the rest with it.
set role authenticated;
select set_config('request.jwt.claim.sub', '13400000-0000-4000-8000-00000000000a', false);
select * from public.save_paper_fill('13400000-0000-4000-8000-0000000000aa', 'order-7', 'TST', 2, 10, 1, 0, 'idea', null, null, null, '{"came_from": "stock_page"}');
select set_config('request.jwt.claim.sub', '13400000-0000-4000-8000-00000000000b', false);
select * from public.save_paper_fill('13400000-0000-4000-8000-0000000000bb', 'order-7', 'TST', 2, 10, 1, 0, 'idea', null, null, null, '{"came_from": "stock_page"}');
reset role;
do $$ declare a uuid := '13400000-0000-4000-8000-00000000000a'; b uuid := '13400000-0000-4000-8000-00000000000b'; trades_b int; n int; begin
  if not exists (select 1 from public.paper_trade_ideas where user_id = a) then raise exception 'account delete: there was no idea to remove'; end if;
  select count(*) into trades_b from public.paper_trades where user_id = b;
  delete from auth.users where id = a;
  select (select count(*) from public.profiles where id = a) + (select count(*) from public.paper_accounts where user_id = a)
    + (select count(*) from public.paper_trades where user_id = a) + (select count(*) from public.paper_positions where user_id = a)
    + (select count(*) from public.paper_orders where user_id = a) + (select count(*) from public.paper_trade_ideas where user_id = a) into n;
  if n <> 0 then raise exception 'account delete: % rows were left behind', n; end if;
  if (select count(*) from public.paper_trades where user_id = b) <> trades_b or not exists (select 1 from public.paper_trade_ideas where user_id = b) then
    raise exception 'account delete: another person''s rows went too';
  end if;
end $$;

delete from public.profiles where id = '13400000-0000-4000-8000-00000000000b';
delete from auth.users where id in ('13400000-0000-4000-8000-00000000000a', '13400000-0000-4000-8000-00000000000b');
\echo 'paper-trade-ideas-owner-only OK - a pretend trade is saved once, whole, and only by its owner'
