-- 154_daily_scores.sql
-- The newest once-a-day score of each company outside the half-hourly scan, one row a company.
--
-- Why a table of its own: the half-hourly scan keeps every reading, so a company added there costs about
-- 876 old prices on its first day and 48 price requests a day, and joins the group the market test measures
-- against. Here a company costs one request a weekday and one row, written over each time.
--
-- This table is also the list: `enabled` puts a company in or takes it out. A company here is NOT turned on
-- in stock_tickers (`scan_enabled`), which would put it in the half-hourly scan and every nightly job.
--
-- The job (workers/daily_scores) runs only while the repository variable ENABLE_DAILY_SCORES is 'true',
-- so applying this changes nothing a reader sees.
--
-- Size: under 1 KB a row, so about 30 KB for the 30 companies below and under 1 MB for 501.
--
-- Public market data, the same for every reader, so anyone may read it; only the service role writes.
-- Because anyone can read the list, never fill it from what readers hold or watch.
-- Idempotent + additive: run again, it keeps each company's `enabled` and readings.
create table if not exists public.daily_scores (
  symbol          text primary key,
  provider_symbol text not null,
  company_name    text not null,
  country         text not null default 'US',
  currency        text not null default 'USD',
  enabled         boolean not null default true,
  -- When the job last asked for it, read or not: the longest unasked go first.
  tried_at        timestamptz,
  -- The newest reading. All empty until the first one; a day that gives none keeps the one before.
  score           numeric check (score between 0 and 100),
  signal_status   text,
  parts           jsonb,
  close           numeric check (close > 0),
  session_day     date,
  read_at         timestamptz
);

alter table public.daily_scores enable row level security;
revoke all on public.daily_scores from public, anon, authenticated;
grant select on public.daily_scores to anon, authenticated;
drop policy if exists daily_scores_read on public.daily_scores;
create policy daily_scores_read on public.daily_scores for select to anon, authenticated using (true);
-- No write policies and no write grants: the service role only.

-- The 30 small companies in Lyra's written research (src/lib/generated/theme-companies.json).
insert into public.daily_scores (symbol, provider_symbol, company_name) values
  ('POWL', 'POWL', 'Powell Industries'),
  ('APLD', 'APLD', 'Applied Digital'),
  ('LUNR', 'LUNR', 'Intuitive Machines'),
  ('RDW', 'RDW', 'Redwire'),
  ('BKSY', 'BKSY', 'BlackSky Technology'),
  ('FLNC', 'FLNC', 'Fluence Energy'),
  ('LEU', 'LEU', 'Centrus Energy'),
  ('UUUU', 'UUUU', 'Energy Fuels'),
  ('NB', 'NB', 'NioCorp Developments'),
  ('CAMT', 'CAMT', 'Camtek'),
  ('ONDS', 'ONDS', 'Ondas Holdings'),
  ('HSAI', 'HSAI', 'Hesai Group'),
  ('SERV', 'SERV', 'Serve Robotics'),
  ('RGTI', 'RGTI', 'Rigetti Computing'),
  ('VOYG', 'VOYG', 'Voyager Technologies'),
  ('FEIM', 'FEIM', 'Frequency Electronics'),
  ('EOSE', 'EOSE', 'Eos Energy Enterprises'),
  ('AMSC', 'AMSC', 'American Superconductor'),
  ('EU', 'EU', 'enCore Energy'),
  ('LTBR', 'LTBR', 'Lightbridge'),
  ('NVTS', 'NVTS', 'Navitas Semiconductor'),
  ('NVX', 'NVX', 'Novonix'),
  ('LAC', 'LAC', 'Lithium Americas'),
  ('PPTA', 'PPTA', 'Perpetua Resources'),
  ('METC', 'METC', 'Ramaco Resources'),
  ('RCAT', 'RCAT', 'Red Cat Holdings'),
  ('UMAC', 'UMAC', 'Unusual Machines'),
  ('AMPX', 'AMPX', 'Amprius Technologies'),
  ('TLS', 'TLS', 'Telos Corporation'),
  ('QUBT', 'QUBT', 'Quantum Computing Inc')
on conflict (symbol) do nothing;
