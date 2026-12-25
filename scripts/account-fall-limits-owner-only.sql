-- account-fall-limits-owner-only.sql - run by migrate-from-zero.sh after the migrations (142).
-- A person's own limit is theirs alone. Proven on a database built from the migrations, as the
-- `authenticated` role with a JWT sub, where row access actually applies:
--   1. The owner can set, change, read and delete their limit, and holds one at a time.
--   2. The table refuses a limit that makes no sense.
--   3. One account cannot read, add, change, hand over or remove another's.
--   4. A caller with no account sees nothing.
--   5. Deleting the account deletes its limit.
-- Fixtures use fixed UUIDs of their own, so they never collide with another script's rows.

set client_min_messages = warning;

delete from public.profiles where id in ('14200000-0000-4000-8000-00000000000a', '14200000-0000-4000-8000-00000000000b');
delete from auth.users where id in ('14200000-0000-4000-8000-00000000000a', '14200000-0000-4000-8000-00000000000b');
insert into auth.users (id, email) values
  ('14200000-0000-4000-8000-00000000000a', 'limit-a@example.test'),
  ('14200000-0000-4000-8000-00000000000b', 'limit-b@example.test')
on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values
  ('14200000-0000-4000-8000-00000000000a', 'limit-a@example.test', 'Limit A'),
  ('14200000-0000-4000-8000-00000000000b', 'limit-b@example.test', 'Limit B')
on conflict (id) do nothing;

insert into public.account_fall_limits (user_id, limit_pct) values ('14200000-0000-4000-8000-00000000000b', 30);

-- What Supabase grants a signed-in account on every public table; the plain database here has to be told.
grant select, insert, update, delete on public.account_fall_limits to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '14200000-0000-4000-8000-00000000000a', false);

-- 1. The owner's own limit.
do $$ declare n int; begin
  insert into public.account_fall_limits (user_id, limit_pct) values (auth.uid(), 20);
  insert into public.account_fall_limits (user_id, limit_pct) values (auth.uid(), 25)
    on conflict (user_id) do update set limit_pct = excluded.limit_pct;
  select count(*) into n from public.account_fall_limits;
  if n <> 1 then raise exception 'owner: sees % rows, expected their own 1', n; end if;
  select limit_pct into n from public.account_fall_limits;
  if n <> 25 then raise exception 'owner: the limit reads %, expected the changed 25', n; end if;
end $$;

-- 2. Limits that make no sense.
do $$ declare bad int; begin
  foreach bad in array array[0, -20, 91, 100] loop
    begin
      update public.account_fall_limits set limit_pct = bad where user_id = auth.uid();
    exception when check_violation then
      continue;
    end;
    raise exception 'refusals: the table took a limit of %', bad;
  end loop;
end $$;

-- 3. Another account's limit.
do $$ declare n int; begin
  update public.account_fall_limits set limit_pct = 1 where user_id = '14200000-0000-4000-8000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'fence: A changed B''s limit'; end if;
  delete from public.account_fall_limits where user_id = '14200000-0000-4000-8000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'fence: A removed B''s limit'; end if;
  begin
    update public.account_fall_limits set user_id = '14200000-0000-4000-8000-00000000000b' where user_id = auth.uid();
    raise exception 'fence: A handed a limit to B';
  exception when insufficient_privilege then null;
  end;
  -- The owner can delete their own, and only theirs goes.
  delete from public.account_fall_limits;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'owner: deleting their limit removed % rows, expected 1', n; end if;
  begin
    insert into public.account_fall_limits (user_id, limit_pct) values ('14200000-0000-4000-8000-00000000000b', 5);
    raise exception 'fence: A set a limit in B''s name';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4. No account.
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if exists (select 1 from public.account_fall_limits) then raise exception 'no account: a limit can be read'; end if;
end $$;

reset role;
do $$ begin
  if not (select relrowsecurity from pg_class where oid = 'public.account_fall_limits'::regclass) then
    raise exception 'account_fall_limits has row level security switched off';
  end if;
  if (select limit_pct from public.account_fall_limits where user_id = '14200000-0000-4000-8000-00000000000b') is distinct from 30 then
    raise exception 'fence: B''s limit did not come through untouched';
  end if;
end $$;

-- 5. The limit goes with the account.
delete from public.profiles where id in ('14200000-0000-4000-8000-00000000000a', '14200000-0000-4000-8000-00000000000b');
do $$ begin
  if exists (select 1 from public.account_fall_limits where user_id::text like '14200000-%') then raise exception 'a deleted account left its limit behind'; end if;
end $$;
delete from auth.users where id in ('14200000-0000-4000-8000-00000000000a', '14200000-0000-4000-8000-00000000000b');
\echo 'account-fall-limits-owner-only OK - a reader''s own limit is theirs alone'
