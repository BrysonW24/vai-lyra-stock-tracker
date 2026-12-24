-- 133_account_deposits.sql
-- What a person said about the monthly amount they agreed with themselves (account_goals, 132). Lyra
-- cannot see a bank account, so the day after the day they chose it asks once: did you add it? One row
-- is one month Lyra asked about: the amount and day at the time, the day it asked, and their answer if
-- they gave one. The row is their history, to open, answer late, correct or delete.
--
-- Three answers: 'added', 'double_next' (twice the usual amount next month) and 'skipped', with a reason
-- if they want to give one. Doubling never compounds: the amount for a month is worked out in code from
-- the goal's usual amount, once or twice, and never from the row before.
--
-- answered_on is a calendar day of theirs and not a time. "Next month" is worked out by comparing it
-- with the day the amount is due, and a time read in another zone could move that by a month.
--
-- Small: at most twelve rows a person a year, about 150 bytes each. Kept with no time limit, because it
-- is their history. Owner-only RLS on read and write, and every row goes with the account. No job reads
-- this table and nothing is sent from it.
--
-- Idempotent + additive: no existing table, column or row is altered, dropped or rewritten. The only
-- policies touched are this table's own, dropped and made again so a second run changes nothing.

create table if not exists public.account_deposits (
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- The month, as its first day.
  month date not null check (extract(day from month) = 1),
  -- What they had agreed to add that month, in `currency`: the usual amount, or twice it.
  agreed_amount numeric not null check (agreed_amount > 0 and agreed_amount <= 2000000000000),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  due_on date not null,
  asked_on date not null,
  -- Null: they have not answered.
  answer text check (answer in ('added', 'double_next', 'skipped')),
  reason text check (char_length(reason) between 1 and 200),
  answered_on date,
  created_at timestamptz not null default now(),
  primary key (user_id, month),
  check (due_on >= month and due_on < month + interval '1 month'),
  check (asked_on > due_on),
  check ((answer is null) = (answered_on is null)),
  check (reason is null or (answer is not null and answer = 'skipped'))
);

comment on table public.account_deposits is
  'One row a month Lyra asked a person about their own monthly amount: the amount and day agreed, the day asked, and their answer. Owner-only, theirs to correct or delete. Read and written by /api/account/goal/deposits.';

alter table public.account_deposits enable row level security;

drop policy if exists account_deposits_owner_sel on public.account_deposits;
create policy account_deposits_owner_sel on public.account_deposits
  for select using (auth.uid() = user_id);

drop policy if exists account_deposits_owner_ins on public.account_deposits;
create policy account_deposits_owner_ins on public.account_deposits
  for insert with check (auth.uid() = user_id);

drop policy if exists account_deposits_owner_upd on public.account_deposits;
create policy account_deposits_owner_upd on public.account_deposits
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists account_deposits_owner_del on public.account_deposits;
create policy account_deposits_owner_del on public.account_deposits
  for delete using (auth.uid() = user_id);
