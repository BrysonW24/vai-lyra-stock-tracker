-- 080_market_events.sql
-- Market moves worth a look (board row 24), written by workers/market_events from stored world
-- sessions. Market facts only, never an account: anyone may read, only the service role writes.
-- A few hundred rows a year. Idempotent + additive (safe to re-run).

create table if not exists public.market_events (
  -- kind:subject:session_date, so a re-run rewrites the same row.
  id text primary key,
  kind text not null check (kind in ('index_move', 'theme_move')),
  subject text not null,
  region text not null check (region in ('asia', 'europe', 'us')),
  -- The trading date at the exchange, not the date the job ran.
  session_date date not null,
  direction text not null check (direction in ('up', 'down')),
  move_pct numeric not null,
  threshold_pct numeric not null check (threshold_pct > 0),
  strength numeric not null,
  tickers text[] not null default '{}',
  themes text[] not null default '{}',
  -- Every figure used, so a reader of the row can check it.
  evidence jsonb not null,
  thread_key text not null,
  thread_day integer not null check (thread_day >= 1),
  previous_event_id text references public.market_events (id) on delete set null,
  detected_at timestamptz not null default now()
);
create index if not exists idx_market_events_date on public.market_events (session_date);

alter table public.market_events enable row level security;
drop policy if exists market_events_read on public.market_events;
create policy market_events_read on public.market_events for select to anon, authenticated using (true);
-- No write policies: the service role only.
