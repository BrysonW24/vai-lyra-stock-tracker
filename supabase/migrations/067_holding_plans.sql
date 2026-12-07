-- 067_holding_plans.sql
-- A person's own plan for a holding (board row 109): why they own it, their price level and the date
-- they mean to look again. One row per person per symbol, readable and writable by its owner only.
-- Not part of preference_profiles: that record is capped at 8 KB and written reasons would outgrow it.
-- The app works without this table (plans stay on the device). Idempotent + additive.

create table if not exists public.holding_plans (
  user_id uuid not null references public.profiles(id) on delete cascade,
  symbol text not null check (char_length(symbol) between 1 and 12),
  reason text not null default '' check (char_length(reason) <= 500),
  level numeric check (level is null or level > 0),
  review_date date,
  updated_at timestamptz not null default now(),
  primary key (user_id, symbol)
);

alter table public.holding_plans enable row level security;
drop policy if exists holding_plans_owner on public.holding_plans;
create policy holding_plans_owner on public.holding_plans
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
