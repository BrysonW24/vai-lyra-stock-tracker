-- account-deposits-owner-only.sql - run by migrate-from-zero.sh after the migrations (133).
-- A person's monthly history is theirs alone. Proven on a database built from the migrations, as the
-- `authenticated` role with a JWT sub, where row access actually applies:
--   1. The owner can add, answer, read and delete their own months.
--   2. The table refuses a row that makes no sense.
--   3. One account cannot read, add, change, hand over or remove another's months.
--   4. A caller with no account sees nothing.
--   5. Deleting the account deletes its months.
-- Fixtures use fixed UUIDs of their own, so they never collide with another script's rows.

set client_min_messages = warning;

delete from public.profiles where id in ('13300000-0000-4000-8000-00000000000a', '13300000-0000-4000-8000-00000000000b');
delete from auth.users where id in ('13300000-0000-4000-8000-00000000000a', '13300000-0000-4000-8000-00000000000b');
insert into auth.users (id, email) values
  ('13300000-0000-4000-8000-00000000000a', 'deposit-a@example.test'),
  ('13300000-0000-4000-8000-00000000000b', 'deposit-b@example.test')
on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values
  ('13300000-0000-4000-8000-00000000000a', 'deposit-a@example.test', 'Deposit A'),
  ('13300000-0000-4000-8000-00000000000b', 'deposit-b@example.test', 'Deposit B')
on conflict (id) do nothing;

insert into public.account_deposits (user_id, month, agreed_amount, currency, due_on, asked_on)
  values ('13300000-0000-4000-8000-00000000000b', date '2027-01-01', 100, 'USD', date '2027-01-01', date '2027-01-02');

-- What Supabase grants a signed-in account on every public table; the plain database here has to be told.
grant select, insert, update, delete on public.account_deposits to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '13300000-0000-4000-8000-00000000000a', false);

-- 1. The owner's own months.
do $$ declare n int; begin
  insert into public.account_deposits (user_id, month, agreed_amount, currency, due_on, asked_on)
    values (auth.uid(), date '2027-01-01', 500, 'AUD', date '2027-01-31', date '2027-02-01'),
           (auth.uid(), date '2027-02-01', 500, 'AUD', date '2027-02-28', date '2027-03-01');
  update public.account_deposits set answer = 'skipped', reason = 'Car repairs', answered_on = date '2027-02-02'
    where month = date '2027-01-01';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'owner: an answer changed % rows, expected 1', n; end if;
  select count(*) into n from public.account_deposits;
  if n <> 2 then raise exception 'owner: sees % rows, expected their own 2', n; end if;
end $$;

-- 2. Rows that make no sense.
do $$ declare bad record; begin
  for bad in
    select * from (values
      ('a month that is not its first day', date '2027-03-02', 500, date '2027-03-05', date '2027-03-06', null, null, null::date),
      ('a due day in another month', date '2027-03-01', 500, date '2027-04-01', date '2027-04-02', null, null, null),
      ('asked before the day had passed', date '2027-03-01', 500, date '2027-03-05', date '2027-03-05', null, null, null),
      ('an amount of nothing', date '2027-03-01', 0, date '2027-03-05', date '2027-03-06', null, null, null),
      ('an answer Lyra does not have', date '2027-03-01', 500, date '2027-03-05', date '2027-03-06', 'maybe', null, date '2027-03-06'),
      ('an answer with no day', date '2027-03-01', 500, date '2027-03-05', date '2027-03-06', 'added', null, null),
      ('a reason with no answer', date '2027-03-01', 500, date '2027-03-05', date '2027-03-06', null, 'why', null),
      ('a reason for a month that was added', date '2027-03-01', 500, date '2027-03-05', date '2027-03-06', 'added', 'why', date '2027-03-06'),
      ('a reason over 200 letters', date '2027-03-01', 500, date '2027-03-05', date '2027-03-06', 'skipped', repeat('a', 201), date '2027-03-06')
    ) as t(what, month, amount, due, asked, answer, reason, answered)
  loop
    begin
      insert into public.account_deposits (user_id, month, agreed_amount, currency, due_on, asked_on, answer, reason, answered_on)
        values (auth.uid(), bad.month, bad.amount, 'AUD', bad.due, bad.asked, bad.answer, bad.reason, bad.answered);
    exception when check_violation then
      continue;
    end;
    raise exception 'refusals: the table took %', bad.what;
  end loop;
end $$;

-- 3. Another account's months.
do $$ declare n int; begin
  select count(*) into n from public.account_deposits where user_id = '13300000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'fence: A can read B''s months'; end if;
  update public.account_deposits set agreed_amount = 1 where user_id = '13300000-0000-4000-8000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'fence: A changed % of B''s months', n; end if;
  delete from public.account_deposits where user_id = '13300000-0000-4000-8000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'fence: A removed % of B''s months', n; end if;
  begin
    insert into public.account_deposits (user_id, month, agreed_amount, currency, due_on, asked_on)
      values ('13300000-0000-4000-8000-00000000000b', date '2027-05-01', 1, 'USD', date '2027-05-01', date '2027-05-02');
    raise exception 'fence: A added a month in B''s name';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.account_deposits set user_id = '13300000-0000-4000-8000-00000000000b' where month = date '2027-02-01';
    raise exception 'fence: A handed a month to B';
  exception when insufficient_privilege then null;
  end;
  -- The owner can delete their own history, and only theirs goes.
  delete from public.account_deposits;
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'owner: deleting their history removed % rows, expected 2', n; end if;
end $$;

-- 4. No account.
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if exists (select 1 from public.account_deposits) then raise exception 'no account: months can be read'; end if;
end $$;

reset role;
do $$ begin
  if not (select relrowsecurity from pg_class where oid = 'public.account_deposits'::regclass) then
    raise exception 'account_deposits has row level security switched off';
  end if;
  if (select agreed_amount from public.account_deposits where user_id = '13300000-0000-4000-8000-00000000000b') is distinct from 100 then
    raise exception 'fence: B''s month did not come through untouched';
  end if;
end $$;

-- 5. The months go with the account.
delete from public.profiles where id in ('13300000-0000-4000-8000-00000000000a', '13300000-0000-4000-8000-00000000000b');
do $$ begin
  if exists (select 1 from public.account_deposits where user_id::text like '13300000-%') then raise exception 'a deleted account left its months behind'; end if;
end $$;
delete from auth.users where id in ('13300000-0000-4000-8000-00000000000a', '13300000-0000-4000-8000-00000000000b');
\echo 'account-deposits-owner-only OK - a monthly history is its owner''s alone'
