-- 068_trade_reasons.sql
-- Decision journal: a person's own reason for a logged trade, with the engine's reading at the time.
-- The reading is stored only when the reason is written within a day of the trade, so it is never
-- a later reading passed off as the one they had in front of them. Later prices are worked out on
-- read and never stored.

create table if not exists public.trade_reasons (
  trade_log_id uuid primary key references public.user_trade_logs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 500),
  engine_score numeric,
  engine_status text,
  created_at timestamptz not null default now()
);

create index if not exists idx_trade_reasons_user on public.trade_reasons(user_id);

alter table public.trade_reasons enable row level security;

drop policy if exists trade_reasons_owner on public.trade_reasons;
create policy trade_reasons_owner on public.trade_reasons for all to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.user_trade_logs t where t.id = trade_log_id and t.user_id = auth.uid())
  );
