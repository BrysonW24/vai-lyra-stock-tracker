-- 142_account_fall_limits.sql
-- How far a person's holdings could fall before it was more than they would sit through, as they said it
-- themselves: one whole percent, 20 for a fall of 20%. The drawdown chart draws it as their own line.
-- It is their answer and never a default: with no row there is no line, and nothing is guessed from how
-- cautious they said they were at setup.
--
-- One row an account, about 60 bytes, kept until they change it, delete it or delete the account.
-- Owner-only RLS on read and write. No job reads this table and nothing is sent from it.
--
-- Idempotent + additive: no existing table, column or row is altered, dropped or rewritten. The only
-- policies touched are this table's own, dropped and made again so a second run changes nothing.

create table if not exists public.account_fall_limits (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  limit_pct smallint not null check (limit_pct between 1 and 90),
  updated_at timestamptz not null default now()
);

comment on table public.account_fall_limits is
  'How far a person said their holdings could fall before it was more than they would sit through, in whole percent. One row an account, owner-only, theirs to change or delete. Read and written by /api/account/fall-limit.';

alter table public.account_fall_limits enable row level security;

drop policy if exists account_fall_limits_owner_sel on public.account_fall_limits;
create policy account_fall_limits_owner_sel on public.account_fall_limits
  for select using (auth.uid() = user_id);

drop policy if exists account_fall_limits_owner_ins on public.account_fall_limits;
create policy account_fall_limits_owner_ins on public.account_fall_limits
  for insert with check (auth.uid() = user_id);

drop policy if exists account_fall_limits_owner_upd on public.account_fall_limits;
create policy account_fall_limits_owner_upd on public.account_fall_limits
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists account_fall_limits_owner_del on public.account_fall_limits;
create policy account_fall_limits_owner_del on public.account_fall_limits
  for delete using (auth.uid() = user_id);
