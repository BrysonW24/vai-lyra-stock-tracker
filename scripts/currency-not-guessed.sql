-- currency-not-guessed.sql - run by migrate-from-zero.sh after the migrations (116).
-- No currency is guessed as US dollars: profiles.base_currency has no default, so a new account (made by the
-- sign-up trigger) starts with none. log_buy_trade refuses a trade whose own currency is not given. With no
-- saved currency it logs the trade, leaves the cash exactly as it is (cash_delta 0, so undo gives back
-- nothing it did not take) and returns cashKept with a reason. With a saved currency it still takes the cash,
-- refuses a cross-currency trade and refuses a buy over the cash. A trade that leaves the cash alone needs no
-- cash set, and undoing it neither writes a cash nor says one came back. Both replaced functions keep 115's
-- settings, with one signature each. Runs as `authenticated` with a JWT sub.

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

-- 2. Each replaced function has one signature and keeps 115's settings: security invoker, search_path public.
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

delete from public.user_trade_logs where user_id in ('66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777', '88888888-8888-8888-8888-888888888888');
delete from public.portfolio_positions where user_id in ('66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777', '88888888-8888-8888-8888-888888888888');
insert into auth.users (id, email) values ('66666666-6666-6666-6666-666666666666', 'no-currency@example.test') on conflict (id) do nothing;
-- The trigger made the profile when it exists (017/018); a shim without it gets the same insert by hand.
insert into public.profiles (id, email, display_name) values ('66666666-6666-6666-6666-666666666666', 'no-currency@example.test', 'No Currency') on conflict (id) do nothing;
insert into public.operator_profiles (user_id) values ('66666666-6666-6666-6666-666666666666') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 1000 where user_id = '66666666-6666-6666-6666-666666666666';

insert into auth.users (id, email) values ('77777777-7777-7777-7777-777777777777', 'aud@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('77777777-7777-7777-7777-777777777777', 'aud@example.test', 'Saved AUD') on conflict (id) do nothing;
update public.profiles set base_currency = 'AUD' where id = '77777777-7777-7777-7777-777777777777';
insert into public.operator_profiles (user_id) values ('77777777-7777-7777-7777-777777777777') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 1000 where user_id = '77777777-7777-7777-7777-777777777777';

-- No currency and no cash set: the trade still logs, and the cash stays empty.
insert into auth.users (id, email) values ('88888888-8888-8888-8888-888888888888', 'no-cash@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('88888888-8888-8888-8888-888888888888', 'no-cash@example.test', 'No Cash') on conflict (id) do nothing;
insert into public.operator_profiles (user_id) values ('88888888-8888-8888-8888-888888888888') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = null where user_id = '88888888-8888-8888-8888-888888888888';

do $$ begin
  if (select base_currency from public.profiles where id = '66666666-6666-6666-6666-666666666666') is not null then
    raise exception 'a new account was given a currency nobody chose';
  end if;
end $$;

insert into public.stock_tickers (symbol, company_name) values ('NCNONE', 'No saved currency'), ('NCAUD.AX', 'Saved AUD'), ('NCUSD', 'A US name'),
  ('NCGONE', 'Removed after a trade that kept the cash'), ('NCNOCASH', 'No cash set')
  on conflict (symbol) do nothing;

grant select, insert, update on public.portfolio_positions, public.user_trade_logs, public.operator_profiles to authenticated;
grant select on public.profiles, public.stock_tickers to authenticated;

set role authenticated;

-- 3. No saved currency: the trade is logged, the cash is left alone, and undo gives back nothing.
select set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666666', false);
do $$ declare r jsonb; cash numeric; log public.user_trade_logs; begin
  r := public.log_buy_trade('NCNONE', 200, 2, 100, 'chat', null, 'USD', 1, null);
  if (r->>'cashKept')::boolean is distinct from true or r->>'reason' is null then
    raise exception 'no saved currency: expected cashKept and a reason, got %', r;
  end if;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 1000 then raise exception 'no saved currency: the cash moved to %', cash; end if;
  if (r->>'cashAvailable')::numeric <> 1000 then raise exception 'no saved currency: reported cash %', r->>'cashAvailable'; end if;
  select * into log from public.user_trade_logs where id = (r->>'id')::uuid;
  if log.cash_delta <> 0 then raise exception 'no saved currency: cash_delta %', log.cash_delta; end if;
  if not exists (select 1 from public.portfolio_positions where user_id = auth.uid() and symbol = 'NCNONE' and is_active and quantity = 2) then
    raise exception 'no saved currency: the trade was not logged';
  end if;
  -- More than the cash is still logged: the cash is not in any named currency to compare with.
  r := public.log_buy_trade('NCNONE', 5000, 50, 100, 'chat', null, 'USD', 0, null);
  if (r->>'cashKept')::boolean is distinct from true then raise exception 'no saved currency: a buy over the cash was refused'; end if;
  perform public.undo_trade_log((r->>'id')::uuid);
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 1000 then raise exception 'no saved currency: undo changed the cash to %', cash; end if;
end $$;

-- 4. A lot removed after a trade that kept the cash: undo does not bring it back, does not say cash came
-- back, and leaves the cash as it is.
do $$ declare r jsonb; note text; cash numeric; begin
  r := public.log_buy_trade('NCGONE', 300, 3, 100, 'chat', null, 'USD', 0, null);
  update public.portfolio_positions set is_active = false where user_id = auth.uid() and symbol = 'NCGONE';
  note := public.undo_trade_log((r->>'id')::uuid)->>'note';
  if note is distinct from 'You removed NCGONE after this trade, so Lyra did not bring it back.' then
    raise exception 'removed lot, cash kept: wrong note %', note;
  end if;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 1000 then raise exception 'removed lot, cash kept: undo changed the cash to %', cash; end if;
end $$;

-- 5. No cash set and no currency saved: logged, the cash stays empty, and undo does not write a 0 into it.
select set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', false);
do $$ declare r jsonb; cash numeric; begin
  r := public.log_buy_trade('NCNOCASH', 100, 1, 100, 'chat', null, 'USD', 0, null);
  if (r->>'cashKept')::boolean is distinct from true then raise exception 'no cash set: expected cashKept, got %', r; end if;
  perform public.undo_trade_log((r->>'id')::uuid);
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash is not null then raise exception 'no cash set: undo wrote a cash of %', cash; end if;
end $$;
select set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666666', false);

-- 6. The trade's own currency must be named: none, or blank, is refused, changing nothing.
do $$ begin
  begin
    perform public.log_buy_trade('NCNONE', 100, 1, 100);
    raise exception 'a trade with no currency was logged';
  exception when raise_exception then
    if sqlerrm like 'a trade with no currency%' then raise; end if;
    if sqlerrm not like 'Lyra does not know which currency NCNONE trades in%' then raise exception 'wrong refusal: %', sqlerrm; end if;
  end;
  begin
    perform public.log_buy_trade('NCNONE', 100, 1, 100, 'chat', null, '  ');
    raise exception 'a trade with a blank currency was logged';
  exception when raise_exception then
    if sqlerrm like 'a trade with a blank%' then raise; end if;
  end;
end $$;

-- 7. Saved AUD: the cash is taken, a USD trade is refused as cross-currency, and a buy over the cash is refused.
select set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', false);
do $$ declare r jsonb; cash numeric; begin
  r := public.log_buy_trade('NCAUD.AX', 200, 2, 100, 'chat', null, 'aud', 1, null);
  if (r->>'cashKept')::boolean is distinct from false or r->>'reason' is not null then
    raise exception 'saved AUD: expected the cash taken with no reason, got %', r;
  end if;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 799 then raise exception 'saved AUD: cash %, expected 799', cash; end if;
  begin
    perform public.log_buy_trade('NCUSD', 100, 1, 100, 'chat', null, 'USD', 0, null);
    raise exception 'a USD trade was logged against AUD cash';
  exception when raise_exception then
    if sqlerrm not like 'Cross-currency trade not supported yet%' then raise; end if;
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

-- 8. With a saved currency, the removed-lot undo still says the cash came back, and gives it back.
do $$ declare r jsonb; note text; cash numeric; begin
  r := public.log_buy_trade('NCAUD.AX', 100, 1, 100, 'chat', null, 'AUD', 0, null);
  update public.portfolio_positions set is_active = false where user_id = auth.uid() and symbol = 'NCAUD.AX';
  note := public.undo_trade_log((r->>'id')::uuid)->>'note';
  if note not like '%The cash it took is back in your available cash.' then raise exception 'saved AUD removed lot: wrong note %', note; end if;
  select cash_available into cash from public.operator_profiles where user_id = auth.uid();
  if cash <> 1000 then raise exception 'saved AUD removed lot: cash %, expected 1000', cash; end if;
end $$;

reset role;
delete from public.user_trade_logs where user_id in ('66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777', '88888888-8888-8888-8888-888888888888');
delete from public.portfolio_positions where user_id in ('66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777', '88888888-8888-8888-8888-888888888888');
