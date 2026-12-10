-- add-holdings-if-absent.sql - run by migrate-from-zero.sh after the migrations (098).
-- Setup's save adds a ticker only when the account holds no ACTIVE row of it, under a per-account
-- lock, and never gets in the way of a second lot. Runs as `authenticated` with a JWT sub, where
-- row-level security applies.

set client_min_messages = warning;

delete from public.portfolio_positions where user_id = '55555555-5555-5555-5555-555555555555';
insert into auth.users (id, email) values ('55555555-5555-5555-5555-555555555555', 'add-if-absent@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('55555555-5555-5555-5555-555555555555', 'add-if-absent@example.test', 'Add If Absent') on conflict (id) do nothing;
insert into public.stock_tickers (symbol, company_name) values ('ADDONE', 'Add if absent one'), ('ADDTWO', 'Add if absent two'), ('ADDSIX', 'Add if absent six') on conflict (symbol) do nothing;

-- Who may call it, and how it runs: signed-in accounts only, as the caller, with an empty search path.
do $$
declare fn record; seen int := 0;
begin
  for fn in
    select p.oid, p.oid::regprocedure::text as sig, p.prosecdef, p.proconfig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'add_holdings_if_absent'
  loop
    seen := seen + 1;
    if fn.prosecdef then raise exception '% is security definer; it must run as the caller', fn.sig; end if;
    if not coalesce(fn.proconfig, '{}') && array['search_path=""', 'search_path='] then
      raise exception '% does not pin an empty search_path: %', fn.sig, fn.proconfig;
    end if;
    if has_function_privilege('anon', fn.oid, 'execute') then raise exception '% can be executed by anon', fn.sig; end if;
    if exists (
      select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.oid = fn.oid and a.grantee = 0 and a.privilege_type = 'EXECUTE'
    ) then
      raise exception '% still grants execute to PUBLIC', fn.sig;
    end if;
    if not has_function_privilege('authenticated', fn.oid, 'execute') then raise exception '% cannot be executed by a signed-in account', fn.sig; end if;
  end loop;
  if seen <> 1 then raise exception 'expected one add_holdings_if_absent, found %', seen; end if;
end $$;

-- Supabase grants table DML to `authenticated`; vanilla Postgres does not (see rls-tenant-fence.sql).
grant select, insert, update on public.portfolio_positions to authenticated;
grant select on public.profiles, public.stock_tickers to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);

-- Two calls in sequence with the same new ticker: one row, and the second call says "already held".
do $$
declare r jsonb; n int; pos record;
begin
  r := public.add_holdings_if_absent('[{"symbol":"addone","quantity":3,"average_buy_price":100}]'::jsonb);
  if r -> 'added' <> '["ADDONE"]'::jsonb or r -> 'already_held' <> '[]'::jsonb or (r ->> 'inserted')::int <> 1 then
    raise exception 'first call should add ADDONE: %', r;
  end if;
  r := public.add_holdings_if_absent('[{"symbol":"ADDONE","quantity":9,"average_buy_price":55}]'::jsonb);
  if r -> 'added' <> '[]'::jsonb or r -> 'already_held' <> '["ADDONE"]'::jsonb or (r ->> 'inserted')::int <> 0 then
    raise exception 'second call should leave ADDONE alone and name it: %', r;
  end if;
  select count(*) into n from public.portfolio_positions where user_id = auth.uid() and symbol = 'ADDONE' and is_active;
  if n <> 1 then raise exception 'expected one ADDONE row after two calls, found %', n; end if;
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'ADDONE' and is_active;
  if pos.quantity <> 3 or pos.average_buy_price <> 100 then
    raise exception 'the held row was changed: qty %, price %', pos.quantity, pos.average_buy_price;
  end if;
end $$;

-- A second lot added the way POST /api/portfolio adds one (a plain insert) still works.
insert into public.portfolio_positions (user_id, symbol, quantity, average_buy_price, purchase_date, is_active)
values (auth.uid(), 'ADDONE', 2, 120, date '2026-12-01', true);

-- With two lots held: the held ticker is named once and both lots stay; a new ticker with no price is
-- added with no cost saved.
do $$
declare r jsonb; n int; price numeric;
begin
  r := public.add_holdings_if_absent('[{"symbol":"ADDONE","quantity":1,"average_buy_price":1},{"symbol":"ADDTWO","quantity":4,"average_buy_price":null},{"symbol":"ADDONE","quantity":7}]'::jsonb);
  if r -> 'added' <> '["ADDTWO"]'::jsonb or r -> 'already_held' <> '["ADDONE"]'::jsonb or (r ->> 'inserted')::int <> 1 then
    raise exception 'expected ADDTWO added and ADDONE held once: %', r;
  end if;
  select count(*) into n from public.portfolio_positions where user_id = auth.uid() and symbol = 'ADDONE' and is_active;
  if n <> 2 then raise exception 'the two ADDONE lots should both stand, found %', n; end if;
  select average_buy_price into price from public.portfolio_positions where user_id = auth.uid() and symbol = 'ADDTWO' and is_active;
  if price is not null then raise exception 'a holding sent with no price was saved with price %', price; end if;
end $$;

-- Two lots of a NEW ticker typed in one call are both kept.
do $$
declare r jsonb; n int;
begin
  r := public.add_holdings_if_absent('[{"symbol":"ADDSIX","quantity":1,"average_buy_price":10,"purchase_date":"2026-11-01"},{"symbol":"ADDSIX","quantity":2,"average_buy_price":12,"purchase_date":"2026-12-01","brokerage_fee":"9.5","notes":"second lot"}]'::jsonb);
  if r -> 'added' <> '["ADDSIX"]'::jsonb or (r ->> 'inserted')::int <> 2 then raise exception 'two lots of a new ticker: %', r; end if;
  select count(*) into n from public.portfolio_positions where user_id = auth.uid() and symbol = 'ADDSIX' and is_active and (brokerage_fee = 9.5 or brokerage_fee = 0);
  if n <> 2 then raise exception 'expected both ADDSIX lots, found %', n; end if;
end $$;

-- A removed holding is not "held": the ticker can be added again.
update public.portfolio_positions set is_active = false where user_id = auth.uid() and symbol = 'ADDTWO';
do $$
declare r jsonb;
begin
  r := public.add_holdings_if_absent('[{"symbol":"ADDTWO","quantity":5,"average_buy_price":20}]'::jsonb);
  if r -> 'added' <> '["ADDTWO"]'::jsonb or r -> 'already_held' <> '[]'::jsonb then raise exception 'a removed holding counted as held: %', r; end if;
end $$;

-- An empty list changes nothing. A bad row refuses the whole call and saves none of it.
do $$
declare r jsonb; n int; refused boolean;
begin
  select count(*) into n from public.portfolio_positions where user_id = auth.uid();
  r := public.add_holdings_if_absent('[]'::jsonb);
  if r -> 'added' <> '[]'::jsonb or (r ->> 'inserted')::int <> 0 then raise exception 'an empty list did something: %', r; end if;
  foreach r in array array[
    '[{"symbol":"ADDTWO","quantity":0,"average_buy_price":5}]'::jsonb,
    '[{"symbol":"NEWONE","quantity":1,"average_buy_price":0}]'::jsonb,
    '[{"symbol":"","quantity":1,"average_buy_price":5}]'::jsonb,
    '{"symbol":"ADDTWO"}'::jsonb
  ] loop
    refused := false;
    begin
      perform public.add_holdings_if_absent(r);
    exception when others then
      refused := true;
    end;
    if not refused then raise exception 'a bad call was accepted: %', r; end if;
  end loop;
  if (select count(*) from public.portfolio_positions where user_id = auth.uid()) <> n then raise exception 'a refused call saved something'; end if;
end $$;

-- With nobody signed in it refuses: there is no user id to pass in its place.
select set_config('request.jwt.claim.sub', '', false);
do $$
declare refused boolean := false;
begin
  begin
    perform public.add_holdings_if_absent('[{"symbol":"ADDONE","quantity":1,"average_buy_price":1}]'::jsonb);
  exception when others then
    refused := true;
  end;
  if not refused then raise exception 'add_holdings_if_absent ran with nobody signed in'; end if;
end $$;

reset role;
delete from public.portfolio_positions where user_id = '55555555-5555-5555-5555-555555555555';
