-- 107_call_records.sql
-- The record of each trim, exit or wait call Lyra showed, and how the price moved afterwards
-- (board rows 287 and 288). Owner-only: direct calls are written only for the founder's own account,
-- and no reader's screen or message reads this table. Idempotent + additive.
--
-- RLS is on with NO policies on purpose: only the service role (the home page's server render, the
-- AI Ops page and the nightly worker) reads or writes it. The anon key and signed-in users see nothing.

create table if not exists public.call_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  symbol text not null,
  call text not null check (call in ('exit', 'trim', 'wait')),
  -- The card it came from (cut_loss, reduce_risk, take_profit and so on).
  kind text not null,
  -- The Sydney day, so a page opened ten times records one call.
  called_on date not null,
  called_at timestamptz not null default now(),
  price numeric not null check (price > 0),
  currency text,
  -- What the engine saw at the time: move, risk state, score, weight, price stamp.
  context jsonb not null default '{}'::jsonb,
  -- Daily close at the 5th, 20th and 60th trading day after the call, and the move to it in percent.
  close_5d numeric,
  close_20d numeric,
  close_60d numeric,
  return_5d numeric,
  return_20d numeric,
  return_60d numeric,
  outcome_updated_at timestamptz
);

create unique index if not exists uq_call_records_day
  on public.call_records (user_id, symbol, call, called_on);
create index if not exists idx_call_records_open
  on public.call_records (called_at)
  where return_60d is null;

alter table public.call_records enable row level security;
