-- 141_indicator_connections.sql
-- How the market charts connect, and what tended to follow: one row for each link and each route in
-- lyra-harness/connections.json, worked out by plain sums (workers/indicators/connections.py) from the ten
-- years of closes the weekday indicator job already has in memory. No price is stored. Shared market facts, no
-- personal data: anyone may read (signed-in and anon), only the service role writes.
--
-- Size: 49 rows (43 links, 6 routes), each about 1 KB, replaced in place every weekday: well under 1 MB for
-- good. Nothing grows, so nothing prunes it.
-- Additive: one new table, no existing row or table touched. Safe to run again.
-- Apply BEFORE or AFTER the code that writes it: until it exists the job prints a notice and skips this step.

create table if not exists public.indicator_connections (
  kind text not null check (kind in ('link', 'route')),
  -- A link is its two chart ids, "CM08-FX01"; a route is its id in connections.json, "oil_up".
  id text not null,
  -- The US session the job compiled for.
  as_of date not null,
  -- A link: {"a", "b", "since", "through", "views": {"day", "week", "month", "18_months"}, "apart"}; each view has the
  -- strength of the whole history, of the past year and of the years before it, from -1 to 1, with a margin and how many separate stretches it
  -- rests on, each full year on its own, and a verdict: linked,
  -- not_steady, no_link or too_few. A route: its trigger, how many separate cases, and for each step the times out
  -- of times, the usual rate, and a verdict: more, less, no_better or too_few.
  facts jsonb not null check (jsonb_typeof(facts) = 'object'),
  written_at timestamptz not null default now(),
  primary key (kind, id)
);

alter table public.indicator_connections enable row level security;
revoke all on public.indicator_connections from public, anon, authenticated;
grant select on public.indicator_connections to anon, authenticated;
drop policy if exists indicator_connections_read on public.indicator_connections;
create policy indicator_connections_read on public.indicator_connections for select to anon, authenticated using (true);
-- No write policies and no write grants: the service role only.
