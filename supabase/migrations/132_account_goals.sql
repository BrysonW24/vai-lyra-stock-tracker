-- 132_account_goals.sql
-- A reader's own goal: a figure to reach or a yearly growth rate, the date to reach it by if they gave
-- one, what they had on the day they set it, and what they add each month. One live goal an account:
-- the account is the key, so setting a new goal replaces the old one. It is never compared with anyone
-- else's.
--
-- Why a table of its own and not more columns on operator_profiles: every AI surface reads the profile
-- in one select, and a column that is not there yet fails that whole read (what 037 did when it had
-- not reached production). This table is read by itself, so until it is applied only the goal is
-- missing: the account route answers "unavailable" and nothing else changes.
--
-- What it does not replace: operator_profiles.goal_target_amount (037) stays where it is. Home, the AI
-- context, What Lyra knows, the Telegram /goal reply and the goal_standing job still read that column.
-- So every write changes both in ONE transaction, through the three functions below: saving a dollar
-- goal sets that figure, saving a yearly rate goal or removing the goal clears it, and the older "set
-- my target" door moves the plan with the figure. The monthly amount is the same number setup asks for
-- (operator_profiles.monthly_contribution, 003), so saving a goal writes it there too; removing the goal
-- leaves it, because it is an answer of its own. A write that fails changes nothing.
--
-- Small: one row an account, about 150 bytes, rewritten in place when the reader changes their goal.
-- Owner-only RLS: a signed-in account reads and writes its own row and no other. The row goes when
-- the account is deleted. Nothing stored here is a forecast or a promise of a return.
--
-- Idempotent + additive: no existing table, column or row is altered, dropped or rewritten. The only
-- policies touched are this table's own, dropped and made again so a second run changes nothing.

create table if not exists public.account_goals (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  -- 'amount': target_value is a figure in `currency`. 'yearly_rate': target_value is a percent a year.
  target_kind text not null check (target_kind in ('amount', 'yearly_rate')),
  target_value numeric not null check (target_value > 0 and target_value <= 1000000000000),
  -- The day to reach it by. Null: the reader set no date.
  target_date date,
  -- What the reader had on started_on, their own calendar day when they set the goal.
  starting_amount numeric not null check (starting_amount >= 0 and starting_amount <= 1000000000000),
  started_on date not null,
  monthly_addition numeric not null default 0 check (monthly_addition >= 0 and monthly_addition <= 1000000000000),
  -- The day of the month they add it, their own choice. 29 to 31 mean the last day of a shorter month.
  addition_day smallint not null default 1 check (addition_day between 1 and 31),
  -- The currency every amount is in: the account's own at the time, never a guessed one.
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (target_date is null or target_date > started_on),
  check (target_kind <> 'yearly_rate' or target_value <= 100)
);

comment on table public.account_goals is
  'One live goal an account: a figure or a yearly rate, an optional date, the starting amount and day, and the monthly addition with its day of the month. Owner-only. Read by /api/account/goal; written only through save_account_goal, clear_account_goal and set_goal_figure, which keep operator_profiles.goal_target_amount in step.';

alter table public.account_goals enable row level security;

drop policy if exists account_goals_owner_sel on public.account_goals;
create policy account_goals_owner_sel on public.account_goals
  for select using (auth.uid() = user_id);

drop policy if exists account_goals_owner_ins on public.account_goals;
create policy account_goals_owner_ins on public.account_goals
  for insert with check (auth.uid() = user_id);

drop policy if exists account_goals_owner_upd on public.account_goals;
create policy account_goals_owner_upd on public.account_goals
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists account_goals_owner_del on public.account_goals;
create policy account_goals_owner_del on public.account_goals
  for delete using (auth.uid() = user_id);

-- Save the caller's goal. Security invoker: row-level security on both tables holds the caller to
-- their own rows, and auth.uid() is the only account id used. The plan row and the Money goal figure
-- (operator_profiles.goal_target_amount, 037) change together or not at all.
create or replace function public.save_account_goal(
  p_kind text,
  p_target_value numeric,
  p_target_date date,
  p_starting_amount numeric,
  p_started_on date,
  p_monthly_addition numeric,
  p_addition_day smallint,
  p_currency text
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'save_account_goal: not signed in' using errcode = '28000';
  end if;

  insert into public.account_goals (user_id, target_kind, target_value, target_date, starting_amount, started_on, monthly_addition, addition_day, currency)
  values (v_user, p_kind, p_target_value, p_target_date, p_starting_amount, p_started_on, p_monthly_addition, p_addition_day, p_currency)
  on conflict (user_id) do update set
    target_kind = excluded.target_kind,
    target_value = excluded.target_value,
    target_date = excluded.target_date,
    starting_amount = excluded.starting_amount,
    started_on = excluded.started_on,
    monthly_addition = excluded.monthly_addition,
    addition_day = excluded.addition_day,
    currency = excluded.currency,
    updated_at = now();

  -- The Money goal is a figure: a dollar goal sets it, a yearly rate goal has none. The monthly amount
  -- is the one setup asks for, so it is kept the same in both places.
  insert into public.operator_profiles (user_id, goal_target_amount, monthly_contribution)
  values (v_user, case when p_kind = 'amount' then p_target_value end, p_monthly_addition)
  on conflict (user_id) do update set
    goal_target_amount = excluded.goal_target_amount,
    monthly_contribution = excluded.monthly_contribution;
end;
$$;

revoke all on function public.save_account_goal(text, numeric, date, numeric, date, numeric, smallint, text) from public, anon;
grant execute on function public.save_account_goal(text, numeric, date, numeric, date, numeric, smallint, text) to authenticated;

-- Remove the caller's goal: the plan row goes and the Money goal figure is cleared, together.
create or replace function public.clear_account_goal()
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'clear_account_goal: not signed in' using errcode = '28000';
  end if;

  delete from public.account_goals where user_id = v_user;
  update public.operator_profiles set goal_target_amount = null where user_id = v_user;
end;
$$;

revoke all on function public.clear_account_goal() from public, anon;
grant execute on function public.clear_account_goal() to authenticated;

-- The older door (POST /api/account/goal sets or clears the Money goal figure alone). With a plan in
-- place the plan follows the figure: a new figure makes it a dollar goal for that amount, keeping its
-- date and amounts; clearing the figure ends a dollar goal. A yearly rate goal has no figure, so
-- clearing leaves it alone. With no plan this writes the figure and nothing else, as before.
--
-- The figure is in the account's currency today. If that has changed since the plan was made, the plan's
-- other amounts are in the old one, so a new figure is refused (22023) and nothing changes. Clearing is
-- always allowed, and is the way out.
create or replace function public.set_goal_figure(p_amount numeric)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_currency text;
begin
  if v_user is null then
    raise exception 'set_goal_figure: not signed in' using errcode = '28000';
  end if;

  select upper(base_currency) into v_currency from public.profiles where id = v_user;
  if p_amount is not null and exists (select 1 from public.account_goals where user_id = v_user and currency is distinct from v_currency) then
    raise exception 'set_goal_figure: the plan is in another currency' using errcode = '22023';
  end if;

  insert into public.operator_profiles (user_id, goal_target_amount)
  values (v_user, p_amount)
  on conflict (user_id) do update set goal_target_amount = excluded.goal_target_amount;

  if p_amount is null then
    delete from public.account_goals where user_id = v_user and target_kind = 'amount';
  else
    update public.account_goals set target_kind = 'amount', target_value = p_amount, updated_at = now() where user_id = v_user;
  end if;
end;
$$;

revoke all on function public.set_goal_figure(numeric) from public, anon;
grant execute on function public.set_goal_figure(numeric) to authenticated;
