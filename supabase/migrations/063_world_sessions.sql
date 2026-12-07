-- 063_world_sessions.sql
-- One row per world instrument per COMPLETED session (v: world sessions, board row 134), written by
-- workers/world_sessions from contracts/world/instruments.json. Shared market facts: anyone may
-- read, only the service role writes. About 67 instruments x 260 sessions = 17,000 rows a year,
-- roughly 5 MB with the key. Idempotent + additive (safe to re-run).

create table if not exists public.world_sessions (
  symbol text not null,
  -- The trading date in the market's own time zone, not the date the job ran.
  session_date date not null,
  close numeric not null check (close > 0),
  previous_close numeric check (previous_close is null or previous_close > 0),
  -- Percent against previous_close; percentage points when unit = 'points' (a yield).
  change numeric,
  unit text not null default 'percent' check (unit in ('percent', 'points')),
  timezone text not null,
  -- 'bar' = the day's closing bar; 'last_trade' = the last price, taken before the bar was written.
  source text not null default 'bar' check (source in ('bar', 'last_trade')),
  read_at timestamptz not null default now(),
  primary key (symbol, session_date)
);
create index if not exists idx_world_sessions_date on public.world_sessions (session_date);

alter table public.world_sessions enable row level security;
drop policy if exists world_sessions_read on public.world_sessions;
create policy world_sessions_read on public.world_sessions for select to anon, authenticated using (true);
-- No write policies: the service role only.
