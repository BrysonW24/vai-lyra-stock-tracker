-- currency-not-guessed.sql - run by migrate-from-zero.sh after the migrations (116).
-- No currency is guessed as US dollars. profiles.base_currency has no default and allows null, so a sign-up
-- through the real trigger has no currency. log_buy_trade refuses a trade when the account has no currency
-- saved, as /api/trades does, and writes nothing: the lot, the cash and the log stay as they were. It refuses
-- a trade whose own currency is not given. With a saved currency it is 115's: the cash is taken, a
-- cross-currency trade and a buy over the cash are refused, and undo gives the cash back. Both trade
-- functions keep one signature and 115's settings. Runs as `authenticated` with a JWT sub.

set client_min_messages = warning;

-- 1. No default and no not-null on the column, and a sign-up through the real trigger (handle_new_user,
-- 017/018) makes a profile with no currency. No profile is inserted by hand for this one.
do $$ begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'base_currency'
      and (column_default is not null or is_nullable <> 'YES')
  ) then
    raise exception 'profiles.base_currency still has a default or is not null';
  end if;
end $$;
do $$ declare v_id uuid := gen_random_uuid(); p public.profiles; begin
  insert into auth.users (id, email) values (v_id, 'signup-' || v_id || '@example.test');
  select * into p from public.profiles where id = v_id;
  if not found then raise exception 'sign-up made no profile'; end if;
  if p.base_currency is not null then raise exception 'sign-up was given the currency %', p.base_currency; end if;
  if not exists (select 1 from public.operator_profiles where user_id = v_id) then raise exception 'sign-up made no operator profile'; end if;
end $$;

-- 2. Each trade function has one signature and keeps 115's settings: security invoker, search_path public.
do $$ declare fn record; begin
  for fn in select proname, count(*) as n, bool_or(prosecdef) as definer,
                   bool_and(coalesce(array_to_string(proconfig, ','), '') like '%search_path=public%') as path
              from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and proname in ('log_buy_trade', 'undo_trade_log') group by proname loop
    if fn.n <> 1 then raise exception '% has % signatures', fn.proname, fn.n; end if;
    if fn.definer then raise exception '% became security definer', fn.proname; end if;
    if not fn.path then raise exception '% lost search_path = public', fn.proname; end if;
  end loop;
  if (select count(distinct proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and proname in ('log_buy_trade', 'undo_trade_log')) <> 2 then
    raise exception 'a trade function is missing';
  end if;
end $$;

delete from public.user_trade_logs where user_id in ('66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777');
delete from public.portfolio_positions where user_id in ('66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777');

-- An account with no currency saved, cash set and a lot already held.
insert into auth.users (id, email) values ('66666666-6666-6666-6666-666666666666', 'no-currency@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('66666666-6666-6666-6666-666666666666', 'no-currency@example.test', 'No Currency') on conflict (id) do nothing;
update public.profiles set base_currency = null where id = '66666666-6666-6666-6666-666666666666';
insert into public.operator_profiles (user_id) values ('66666666-6666-6666-6666-666666666666') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 1000 where user_id = '66666666-6666-6666-6666-666666666666';

-- An account with AUD saved.
insert into auth.users (id, email) values ('77777777-7777-7777-7777-777777777777', 'aud@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('77777777-7777-7777-7777-777777777777', 'aud@example.test', 'Saved AUD') on conflict (id) do nothing;
update public.profiles set base_currency = 'AUD' where id = '77777777-7777-7777-7777-777777777777';
insert into public.operator_profiles (user_id) values ('77777777-7777-7777-7777-777777777777') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 1000 where user_id = '77777777-7777-7777-7777-777777777777';

insert into public.stock_tickers (symbol, company_name) values ('NCHELD', 'Held, no saved currency'), ('NCNEW', 'Not held, no saved currency'),
  ('NCAUD.AX', 'Saved AUD'), ('NCUSD', 'A US name')
  on conflict (symbol) do nothing;
insert into public.portfolio_positions (user_id, symbol, quantity, average_buy_price, brokerage_fee, currency, is_active)
  values ('66666666-6666-6666-6666-666666666666', 'NCHELD', 4, 50, 2, 'USD', true);

grant select, insert, update on public.portfolio_positions, public.user_trade_logs, public.operator_profiles to authenticated;
grant select on public.profiles, public.stock_tickers to authenticated;

set role authenticated;

-- 3. No currency saved: refused in the route's words, into a held lot and into a new one, and nothing is
-- written - the lot, the cash and the log are as they were.
select set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666666', false);
do $$ declare pos public.portfolio_positions; cash numeric; sym text; begin
  foreach sym in array array['NCHELD', 'NCNEW'] loop
    begin
      perform public.log_buy_trade(sym, 200, 2, 100, 'chat', null, 'USD', 1, null);
      raise exception 'no saved currency: a % trade was logged', sym;
    exception when raise_exception then
      if sqlerrm like 'no saved currency:%' then raise; end if;
      if sqlerrm is distinct from 'Your currency isn''t set, so this trade was not logged. Set it in Your money.' then
        raise exception 'no saved currency: wrong refusal %', sqlerrm;
      end if;
    end;
  end loop;
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'NCHELD';
  if pos.quantity <> 4 or pos.average_buy_price <> 50 or pos.brokerage_fee <> 2 or pos.currency <> 'USD' or not pos.is_active then
    raise exception 'no saved currency: the held lot changed: qty %, avg %, fee %, currency %', pos.quantity, pos.average_buy_price, pos.brokerage_fee, pos.currency;
  end if;
  if exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'NCNEW') then
    raise exception 'no saved currency: a lot was opened';
  end if;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 1000 then raise exception 'no saved currency: the cash moved to %', cash; end if;
  if exists (select 1 from public.user_trade_logs where user_id = auth.uid()) then
    raise exception 'no saved currency: a log row was written';
  end if;
end $$;

-- 4. The trade's own currency must be named: none, or blank, is refused with a currency saved, changing nothing.
select set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', false);
do $$ declare cash numeric; begin
  begin
    perform public.log_buy_trade('NCAUD.AX', 100, 1, 100);
    raise exception 'a trade with no currency was logged';
  exception when raise_exception then
    if sqlerrm like 'a trade with no currency%' then raise; end if;
    if sqlerrm not like 'Lyra could not tell which currency NCAUD.AX trades in%' then raise exception 'wrong refusal: %', sqlerrm; end if;
  end;
  begin
    perform public.log_buy_trade('NCAUD.AX', 100, 1, 100, 'chat', null, '  ');
    raise exception 'a trade with a blank currency was logged';
  exception when raise_exception then
    if sqlerrm like 'a trade with a blank%' then raise; end if;
  end;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 1000 or exists (select 1 from public.user_trade_logs where user_id = auth.uid())
     or exists (select 1 from public.portfolio_positions where user_id = auth.uid()) then
    raise exception 'a refused trade with no currency changed something';
  end if;
end $$;

-- 5. Saved AUD, as 115: the cash is taken, a USD trade is refused as cross-currency, a buy over the cash is
-- refused, and undo gives the cash back.
do $$ declare r jsonb; cash numeric; begin
  r := public.log_buy_trade('NCAUD.AX', 200, 2, 100, 'chat', null, 'aud', 1, null);
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 799 then raise exception 'saved AUD: cash %, expected 799', cash; end if;
  if r->>'currency' is distinct from 'AUD' then raise exception 'saved AUD: logged in %', r->>'currency'; end if;
  begin
    perform public.log_buy_trade('NCUSD', 100, 1, 100, 'chat', null, 'USD', 0, null);
    raise exception 'a USD trade was logged against AUD cash';
  exception when raise_exception then
    if sqlerrm not like 'Cross-currency trade not supported yet: NCUSD trades in USD, but your account is in AUD.%' then raise; end if;
  end;
  begin
    perform public.log_buy_trade('NCAUD.AX', 5000, 50, 100, 'chat', null, 'AUD', 0, null);
    raise exception 'a buy over the cash was logged';
  exception when raise_exception then
    if sqlerrm not like 'Not enough available cash%' then raise; end if;
  end;
  perform public.undo_trade_log((r->>'id')::uuid);
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 1000 then raise exception 'saved AUD: undo left cash %', cash; end if;
end $$;

reset role;
delete from public.user_trade_logs where user_id in ('66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777');
delete from public.portfolio_positions where user_id in ('66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777');
