-- 101_crossover_signals.sql
-- Board row 526. Several independent families of source unusually active on the same name (or theme) in the
-- same window. One row per crossover, rewritten each night; one that no longer holds is deleted. Each row
-- carries its families, the reading of each in plain words, and every source with its name, link and time read
-- (row 525). It describes attention, never direction. Additive and safe to re-run.
create table if not exists public.crossover_signals (
  id           text primary key,            -- kind:subject, so a re-run rewrites the same row
  kind         text not null check (kind in ('symbol', 'theme')),
  subject      text not null,
  window_end   date not null,
  k            integer not null check (k >= 2),
  intensity    numeric not null,
  description  text not null,
  families     jsonb not null default '[]'::jsonb,  -- [{family, z, text, sources: [{name, url, read_at}]}]
  names        text[] not null default '{}',        -- theme crossovers: the member names
  read_at      timestamptz not null default now()
);
create index if not exists idx_crossover_signals_rank on public.crossover_signals (k desc, intensity desc);

alter table public.crossover_signals enable row level security;
drop policy if exists crossover_signals_read on public.crossover_signals;
create policy crossover_signals_read on public.crossover_signals for select to anon, authenticated using (true);
-- No write policies: the service role only.
