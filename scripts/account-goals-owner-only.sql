-- account-goals-owner-only.sql - run by migrate-from-zero.sh after the migrations (132).
-- A reader's goal as a plan is theirs alone, and it never disagrees with the older Money goal figure
-- (operator_profiles.goal_target_amount, 037). Proven on a database built from the migrations, as the
-- `authenticated` role with a JWT sub, where row access actually applies:
--   1. The three functions have one signature each, stay security invoker with search_path public, and
--      can be run by a signed-in account and by nobody else.
--   2. Saving, changing and removing a goal moves the plan and the figure together.
--   3. A save the table refuses changes nothing: not the plan, not the figure.
--   4. One account cannot read, add, change or remove another's plan, directly or through a function.
--   5. A caller with no account is refused.
--   6. Deleting the account deletes its plan.
--   7. A figure in a new account currency is never written into a plan made in the old one.
-- Fixtures use fixed UUIDs of their own, so they never collide with another script's rows.

set client_min_messages = warning;

-- A re-run on a kept scratch database starts clean. The plans go with the accounts.
delete from public.profiles where id in ('13200000-0000-4000-8000-00000000000a', '13200000-0000-4000-8000-00000000000b');
delete from auth.users where id in ('13200000-0000-4000-8000-00000000000a', '13200000-0000-4000-8000-00000000000b');

insert into auth.users (id, email) values
  ('13200000-0000-4000-8000-00000000000a', 'goal-a@example.test'),
  ('13200000-0000-4000-8000-00000000000b', 'goal-b@example.test')
on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values
  ('13200000-0000-4000-8000-00000000000a', 'goal-a@example.test', 'Goal A'),
  ('13200000-0000-4000-8000-00000000000b', 'goal-b@example.test', 'Goal B')
on conflict (id) do nothing;
update public.profiles set base_currency = 'AUD' where id = '13200000-0000-4000-8000-00000000000a';
insert into public.operator_profiles (user_id) values
  ('13200000-0000-4000-8000-00000000000a'), ('13200000-0000-4000-8000-00000000000b')
on conflict (user_id) do nothing;
update public.operator_profiles set goal_target_amount = null, cash_available = 700
  where user_id in ('13200000-0000-4000-8000-00000000000a', '13200000-0000-4000-8000-00000000000b');

-- B has a goal of their own, written by the owner of the database. It must come through untouched.
insert into public.account_goals (user_id, target_kind, target_value, target_date, starting_amount, started_on, monthly_addition, currency)
  values ('13200000-0000-4000-8000-00000000000b', 'amount', 50000, date '2030-01-01', 1000, date '2026-12-24', 100, 'USD');
update public.operator_profiles set goal_target_amount = 50000 where user_id = '13200000-0000-4000-8000-00000000000b';

-- 1. One signature each, security invoker, search_path public, signed-in accounts only.
do $$ declare fn record; seen int := 0; begin
  for fn in
    select p.oid, p.proname, p.oid::regprocedure::text as sig, p.prosecdef,
           coalesce(array_to_string(p.proconfig, ','), '') as config
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('save_account_goal', 'clear_account_goal', 'set_goal_figure')
  loop
    seen := seen + 1;
    if fn.prosecdef then raise exception '% is security definer', fn.sig; end if;
    if fn.config not like '%search_path=public%' then raise exception '% has no search_path = public', fn.sig; end if;
    if has_function_privilege('anon', fn.oid, 'execute') then raise exception '% can be executed by anon', fn.sig; end if;
    if exists (
      select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.oid = fn.oid and a.grantee = 0 and a.privilege_type = 'EXECUTE'
    ) then raise exception '% still grants execute to PUBLIC', fn.sig; end if;
    if not has_function_privilege('authenticated', fn.oid, 'execute') then raise exception '% cannot be executed by a signed-in account', fn.sig; end if;
  end loop;
  if seen <> 3 then raise exception 'expected the three goal functions with one signature each, found % signatures', seen; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.account_goals'::regclass) then
    raise exception 'account_goals has row level security switched off';
  end if;
end $$;

-- What Supabase grants a signed-in account on every public table; the plain database here has to be told.
grant select, insert, update, delete on public.account_goals to authenticated;
grant select, insert, update on public.operator_profiles to authenticated;
grant select on public.profiles to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '13200000-0000-4000-8000-00000000000a', false);

-- 2. Saving, changing and removing a goal moves the plan and the figure together.
do $$ declare plan public.account_goals; figure numeric; cash numeric; monthly numeric; n int; begin
  -- A dollar goal: one row, and the figure is its target.
  perform public.save_account_goal('amount', 250000, date '2034-06-30', 82000, date '2026-12-24', 500, 15::smallint, 'AUD');
  select * into plan from public.account_goals where user_id = auth.uid();
  if not found then raise exception 'save: no plan was written'; end if;
  if plan.target_kind <> 'amount' or plan.target_value <> 250000 or plan.target_date <> date '2034-06-30'
     or plan.starting_amount <> 82000 or plan.started_on <> date '2026-12-24' or plan.monthly_addition <> 500 or plan.currency <> 'AUD' then
    raise exception 'save: the plan is not what was sent: %', row_to_json(plan);
  end if;
  select goal_target_amount, cash_available, monthly_contribution into figure, cash, monthly from public.operator_profiles where user_id = auth.uid();
  if figure is distinct from 250000 then raise exception 'save: the figure is %, expected 250000', figure; end if;
  if cash is distinct from 700 then raise exception 'save: the cash figure moved to %', cash; end if;
  if monthly is distinct from 500 then raise exception 'save: the monthly amount in setup is %, expected 500', monthly; end if;
  if (select addition_day from public.account_goals where user_id = auth.uid()) is distinct from 15 then raise exception 'save: the day of the month was not kept'; end if;

  -- Saving again rewrites the one row in place.
  perform public.save_account_goal('amount', 300000, date '2035-06-30', 90000, date '2026-12-25', 600, 15::smallint, 'AUD');
  select count(*) into n from public.account_goals where user_id = auth.uid();
  if n <> 1 then raise exception 'save twice: % rows, expected 1', n; end if;
  select * into plan from public.account_goals where user_id = auth.uid();
  if plan.target_value <> 300000 or plan.target_date <> date '2035-06-30' or plan.starting_amount <> 90000 or plan.monthly_addition <> 600 then
    raise exception 'save twice: the row was not rewritten: %', row_to_json(plan);
  end if;
  select goal_target_amount into figure from public.operator_profiles where user_id = auth.uid();
  if figure is distinct from 300000 then raise exception 'save twice: the figure is %, expected 300000', figure; end if;

  -- A yearly rate goal has no figure.
  perform public.save_account_goal('yearly_rate', 8, date '2035-06-30', 90000, date '2026-12-25', 600, 15::smallint, 'AUD');
  select * into plan from public.account_goals where user_id = auth.uid();
  if plan.target_kind <> 'yearly_rate' or plan.target_value <> 8 then raise exception 'rate goal: the plan is %', row_to_json(plan); end if;

  -- A date is optional, for either kind. Saving without one takes the old date away.
  perform public.save_account_goal('amount', 300000, null, 90000, date '2026-12-25', 600, 15::smallint, 'AUD');
  select * into plan from public.account_goals where user_id = auth.uid();
  if plan.target_kind <> 'amount' or plan.target_value <> 300000 or plan.target_date is not null then raise exception 'no date: the plan is %', row_to_json(plan); end if;
  perform public.save_account_goal('yearly_rate', 8, null, 90000, date '2026-12-25', 600, 15::smallint, 'AUD');
  select * into plan from public.account_goals where user_id = auth.uid();
  if plan.target_kind <> 'yearly_rate' or plan.target_date is not null then raise exception 'rate goal with no date: the plan is %', row_to_json(plan); end if;
  perform public.save_account_goal('yearly_rate', 8, date '2035-06-30', 90000, date '2026-12-25', 600, 15::smallint, 'AUD');
  select goal_target_amount into figure from public.operator_profiles where user_id = auth.uid();
  if figure is not null then raise exception 'rate goal: the figure is %, expected none', figure; end if;

  -- The older door, clearing: a yearly rate goal has no figure to clear, so it stays.
  perform public.set_goal_figure(null);
  if not exists (select 1 from public.account_goals where user_id = auth.uid() and target_kind = 'yearly_rate') then
    raise exception 'older door, clear: the yearly rate goal was removed';
  end if;

  -- The older door, a new figure: the plan becomes a dollar goal for it and keeps its date and amounts.
  perform public.set_goal_figure(400000);
  select * into plan from public.account_goals where user_id = auth.uid();
  if plan.target_kind <> 'amount' or plan.target_value <> 400000 or plan.target_date <> date '2035-06-30'
     or plan.starting_amount <> 90000 or plan.monthly_addition <> 600 then
    raise exception 'older door, set: the plan is %', row_to_json(plan);
  end if;
  select goal_target_amount into figure from public.operator_profiles where user_id = auth.uid();
  if figure is distinct from 400000 then raise exception 'older door, set: the figure is %, expected 400000', figure; end if;

  -- The older door, clearing a dollar goal: the plan goes with the figure.
  perform public.set_goal_figure(null);
  if exists (select 1 from public.account_goals where user_id = auth.uid()) then raise exception 'older door, clear: the dollar goal stayed'; end if;
  select goal_target_amount into figure from public.operator_profiles where user_id = auth.uid();
  if figure is not null then raise exception 'older door, clear: the figure is %, expected none', figure; end if;

  -- The older door with no plan writes the figure and makes no plan.
  perform public.set_goal_figure(120000);
  if exists (select 1 from public.account_goals where user_id = auth.uid()) then raise exception 'older door, no plan: a plan was made'; end if;
  select goal_target_amount into figure from public.operator_profiles where user_id = auth.uid();
  if figure is distinct from 120000 then raise exception 'older door, no plan: the figure is %, expected 120000', figure; end if;

  -- Removing the goal clears the plan and the figure.
  perform public.save_account_goal('amount', 250000, date '2034-06-30', 82000, date '2026-12-24', 500, 15::smallint, 'AUD');
  perform public.clear_account_goal();
  if exists (select 1 from public.account_goals where user_id = auth.uid()) then raise exception 'remove: the plan stayed'; end if;
  select goal_target_amount, cash_available, monthly_contribution into figure, cash, monthly from public.operator_profiles where user_id = auth.uid();
  if figure is not null then raise exception 'remove: the figure is %, expected none', figure; end if;
  if monthly is distinct from 500 then raise exception 'remove: the monthly amount in setup is %, expected it left at 500', monthly; end if;
  if cash is distinct from 700 then raise exception 'remove: the cash figure moved to %', cash; end if;
  -- Removing a goal that is not there is not an error.
  perform public.clear_account_goal();
end $$;

-- 7. The account moves to US dollars after a plan in Australian ones. A new figure is refused and changes
--    nothing, for either kind of goal. Clearing still works, and then the figure can be set.
do $$ begin
  perform public.save_account_goal('amount', 250000, date '2034-06-30', 82000, date '2026-12-24', 500, 15::smallint, 'AUD');
end $$;
reset role;
update public.profiles set base_currency = 'USD' where id = '13200000-0000-4000-8000-00000000000a';
set role authenticated;
do $$ declare plan public.account_goals; figure numeric; begin
  begin
    perform public.set_goal_figure(400000);
    raise exception 'other currency: the figure was written into the plan';
  exception when invalid_parameter_value then null;
  end;
  select * into plan from public.account_goals where user_id = auth.uid();
  select goal_target_amount into figure from public.operator_profiles where user_id = auth.uid();
  if plan.target_value <> 250000 or plan.currency <> 'AUD' or figure is distinct from 250000 then
    raise exception 'other currency: something changed: plan %, figure %', row_to_json(plan), figure;
  end if;
  perform public.set_goal_figure(null);
  if exists (select 1 from public.account_goals where user_id = auth.uid()) then raise exception 'other currency: clearing left the plan'; end if;
  perform public.set_goal_figure(400000);
  select goal_target_amount into figure from public.operator_profiles where user_id = auth.uid();
  if figure is distinct from 400000 then raise exception 'other currency: after clearing the figure is %, expected 400000', figure; end if;

  perform public.save_account_goal('yearly_rate', 8, null, 90000, date '2026-12-25', 600, 15::smallint, 'AUD');
  begin
    perform public.set_goal_figure(400000);
    raise exception 'other currency: a rate goal took a figure in another currency';
  exception when invalid_parameter_value then null;
  end;
  perform public.clear_account_goal();
end $$;
reset role;
update public.profiles set base_currency = 'AUD' where id = '13200000-0000-4000-8000-00000000000a';
set role authenticated;

-- 3. A save the table refuses changes nothing: the plan and the figure stay as they were.
do $$ declare plan public.account_goals; figure numeric; bad record; begin
  perform public.save_account_goal('amount', 250000, date '2034-06-30', 82000, date '2026-12-24', 500, 15::smallint, 'AUD');
  for bad in
    select * from (values
      ('a yearly rate above 100', 'yearly_rate', 150::numeric, date '2034-06-30', 82000::numeric, date '2026-12-24', 500::numeric, 'AUD'),
      ('a date on the start day', 'amount', 900000, date '2026-12-24', 82000, date '2026-12-24', 500, 'AUD'),
      ('a date before the start day', 'amount', 900000, date '2026-06-30', 82000, date '2026-12-24', 500, 'AUD'),
      ('a target of nothing', 'amount', 0, date '2034-06-30', 82000, date '2026-12-24', 500, 'AUD'),
      ('a target past the ceiling', 'amount', 1000000000000.01, date '2034-06-30', 82000, date '2026-12-24', 500, 'AUD'),
      ('a start below zero', 'amount', 900000, date '2034-06-30', -1, date '2026-12-24', 500, 'AUD'),
      ('a monthly amount below zero', 'amount', 900000, date '2034-06-30', 82000, date '2026-12-24', -1, 'AUD'),
      ('a kind Lyra does not have', 'percent', 900000, date '2034-06-30', 82000, date '2026-12-24', 500, 'AUD'),
      ('a currency that is not a code', 'amount', 900000, date '2034-06-30', 82000, date '2026-12-24', 500, 'aud')
    ) as t(what, kind, target, by_date, starting, started, monthly, currency)
  loop
    begin
      perform public.save_account_goal(bad.kind, bad.target, bad.by_date, bad.starting, bad.started, bad.monthly, 15::smallint, bad.currency);
      raise exception 'refused save: % was saved', bad.what;
    exception when check_violation then
      null;
    end;
    select * into plan from public.account_goals where user_id = auth.uid();
    select goal_target_amount into figure from public.operator_profiles where user_id = auth.uid();
    if plan.target_kind <> 'amount' or plan.target_value <> 250000 or plan.target_date <> date '2034-06-30' or figure is distinct from 250000 then
      raise exception 'refused save: % changed something: plan %, figure %', bad.what, row_to_json(plan), figure;
    end if;
  end loop;
  -- A missing piece is refused too.
  begin
    perform public.save_account_goal('amount', 900000, date '2034-06-30', null, date '2026-12-24', 500, 15::smallint, 'AUD');
    raise exception 'refused save: a goal with no starting amount was saved';
  exception when not_null_violation then
    null;
  end;
end $$;

-- 4. A sees only their own plan and cannot touch B's, directly or through a function.
do $$ declare n int; begin
  select count(*) into n from public.account_goals;
  if n <> 1 then raise exception 'fence: A sees % plans, expected only their own', n; end if;
  if exists (select 1 from public.account_goals where user_id = '13200000-0000-4000-8000-00000000000b') then
    raise exception 'fence: A can read B''s plan';
  end if;

  update public.account_goals set target_value = 1 where user_id = '13200000-0000-4000-8000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'fence: A changed % of B''s rows', n; end if;

  delete from public.account_goals where user_id = '13200000-0000-4000-8000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'fence: A removed % of B''s rows', n; end if;

  -- A cannot hand their own row to B either.
  begin
    update public.account_goals set user_id = '13200000-0000-4000-8000-00000000000b' where user_id = auth.uid();
    raise exception 'fence: A moved a plan onto B';
  exception when insufficient_privilege or unique_violation then
    null;
  end;

  -- Every function acts on the caller's own row and no other.
  perform public.set_goal_figure(null);
  perform public.clear_account_goal();
end $$;

-- A cannot write a plan in B's name: not as a new row, and not by writing over B's row.
do $$ begin
  begin
    insert into public.account_goals (user_id, target_kind, target_value, target_date, starting_amount, started_on, monthly_addition, currency)
      values ('13200000-0000-4000-8000-00000000000b', 'amount', 1, date '2030-01-01', 0, date '2026-12-24', 0, 'USD');
    raise exception 'fence: A added a plan in B''s name';
  exception when insufficient_privilege then
    null;
  end;
  begin
    insert into public.account_goals (user_id, target_kind, target_value, target_date, starting_amount, started_on, monthly_addition, currency)
      values ('13200000-0000-4000-8000-00000000000b', 'amount', 1, date '2030-01-01', 0, date '2026-12-24', 0, 'USD')
      on conflict (user_id) do update set target_value = 1;
    raise exception 'fence: A wrote over B''s plan';
  exception when insufficient_privilege then
    null;
  end;
end $$;

-- 5. A caller with no account is refused by every function, and anon cannot run them at all.
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin
    perform public.save_account_goal('amount', 250000, date '2034-06-30', 82000, date '2026-12-24', 500, 15::smallint, 'AUD');
    raise exception 'no account: a goal was saved';
  exception when invalid_authorization_specification then null;
  end;
  begin
    perform public.clear_account_goal();
    raise exception 'no account: a goal was removed';
  exception when invalid_authorization_specification then null;
  end;
  begin
    perform public.set_goal_figure(5000);
    raise exception 'no account: a figure was set';
  exception when invalid_authorization_specification then null;
  end;
end $$;

reset role;
set role anon;
do $$ begin
  begin
    perform public.clear_account_goal();
    raise exception 'anon ran clear_account_goal';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Back as the owner of the database: B's plan and figure are exactly as they were written.
do $$ declare plan public.account_goals; figure numeric; begin
  select * into plan from public.account_goals where user_id = '13200000-0000-4000-8000-00000000000b';
  if not found then raise exception 'fence: B''s plan is gone'; end if;
  if plan.target_kind <> 'amount' or plan.target_value <> 50000 or plan.target_date <> date '2030-01-01'
     or plan.starting_amount <> 1000 or plan.monthly_addition <> 100 or plan.currency <> 'USD' then
    raise exception 'fence: B''s plan changed: %', row_to_json(plan);
  end if;
  select goal_target_amount into figure from public.operator_profiles where user_id = '13200000-0000-4000-8000-00000000000b';
  if figure is distinct from 50000 then raise exception 'fence: B''s figure is %, expected 50000', figure; end if;
  if (select count(*) from public.account_goals where user_id = '13200000-0000-4000-8000-00000000000a') <> 0 then
    raise exception 'A''s plan was not removed';
  end if;
end $$;

-- 6. Deleting the account deletes its plan.
delete from public.profiles where id = '13200000-0000-4000-8000-00000000000b';
do $$ begin
  if exists (select 1 from public.account_goals where user_id = '13200000-0000-4000-8000-00000000000b') then
    raise exception 'a deleted account left its goal plan behind';
  end if;
end $$;

-- Leave nothing behind: the next script, and the restore drill, see no rows of these.
delete from public.profiles where id in ('13200000-0000-4000-8000-00000000000a', '13200000-0000-4000-8000-00000000000b');
delete from auth.users where id in ('13200000-0000-4000-8000-00000000000a', '13200000-0000-4000-8000-00000000000b');
