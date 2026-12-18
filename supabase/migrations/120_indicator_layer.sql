-- 120_indicator_layer.sql
-- The indicator layer (workers/indicators, design reader-harness/INDICATORS.md): deterministic facts for
-- the 100 market charts and 60 funds in lyra-harness/indicators.json, and one compiled summary a day.
-- Written by indicators.yml at 21:10 UTC Monday to Friday. Shared market facts, no personal data: anyone
-- may read (signed-in and anon), only the service role writes, which bypasses row level security, so no
-- write policy is created.
--
-- Size: about 144 rows a day (the 100 charts and the 44 funds no chart already covers), kept 35 days by the
-- job itself (about 5,000 rows, ~2.3 MB with the key); one summary a day kept 400 days (~1-2 MB). The job
-- prunes both tables at the end of every run; it does not wait for PRUNE_OLD_ROWS.
-- Apply BEFORE the workflow's first scheduled run; until then the job exits with a notice and writes nothing.
-- Idempotent + additive (safe to re-run).

create table if not exists public.indicator_days (
  -- An id from lyra-harness/indicators.json: EQ01..AU18 for the charts, ET01..ET60 for the funds.
  chart_id text not null,
  -- The date of the chart's newest finished bar, in its own market's time zone (not the date the job ran).
  as_of date not null,
  -- May be zero or below for a curve, a spread or an oil price.
  close numeric not null,
  -- Gaps and changes are percent, or percentage points for yields, curves, spreads, rates and breadth.
  unit text not null check (unit in ('percent', 'points')),
  trend_d text check (trend_d in ('up', 'down', 'flat')),
  trend_w text check (trend_w in ('up', 'down', 'flat')),
  trend_m text check (trend_m in ('up', 'down', 'flat')),
  vs50 text check (vs50 in ('above', 'below')),
  vs200 text check (vs200 in ('above', 'below')),
  gap50 numeric,
  gap200 numeric,
  -- Below the highest close of 252 sessions.
  from_high numeric,
  extreme text check (extreme in ('high', 'low')),
  turning text check (turning in ('up', 'down')),
  chg20 numeric,
  -- {"with": pair id, "corr", "z", "pair_z", "diverging"}; null when the chart has no pair or too little history.
  divergence jsonb,
  -- [{"event", "dir", "on", "record": {"n", "right", "rate", "usual", "verdict"}, "confirmed_by": [names],
  -- "not_confirmed_by": [names]}]: changes on this bar, written once, by the first run that saw it. verdict
  -- is better_than_usual or worse_than_usual only with 30 or more cases and a gap of two standard errors;
  -- otherwise no_better_than_usual or too_few_cases. A partner (the chart's pair, or a chart naming it as
  -- theirs) confirms when its weekly trend points the way their one-year correlation says it should.
  changed_today jsonb not null default '[]'::jsonb check (jsonb_typeof(changed_today) = 'array'),
  -- Why this bar was already not current when written ('behind', 'not_updating'), else null.
  stale text check (stale in ('behind', 'not_updating')),
  -- A futures session that moved 4 standard deviations: held as a possible contract roll, no changes reported.
  held_as_roll boolean not null default false,
  written_at timestamptz not null default now(),
  primary key (chart_id, as_of)
);
create index if not exists idx_indicator_days_as_of on public.indicator_days (as_of);

alter table public.indicator_days enable row level security;
drop policy if exists indicator_days_read on public.indicator_days;
create policy indicator_days_read on public.indicator_days for select to anon, authenticated using (true);

create table if not exists public.indicator_summaries (
  -- The US session the run compiled for.
  as_of date primary key,
  -- The compiled summary: counts per class, new highs and lows, this week's turns, the biggest moves,
  -- diverging pairs, the changes quotable under the strict rule, and which charts were not current.
  summary jsonb not null check (jsonb_typeof(summary) = 'object'),
  charts integer not null check (charts >= 0),
  current integer not null check (current >= 0 and current <= charts),
  -- The day's read, written from the summary only by an open model and checked by code (filled later;
  -- null when there is no read, for instance under 90 current charts).
  read_text text,
  read_model text,
  read_prompt_version text,
  read_at timestamptz,
  compiled_at timestamptz not null default now()
);

alter table public.indicator_summaries enable row level security;
drop policy if exists indicator_summaries_read on public.indicator_summaries;
create policy indicator_summaries_read on public.indicator_summaries for select to anon, authenticated using (true);
