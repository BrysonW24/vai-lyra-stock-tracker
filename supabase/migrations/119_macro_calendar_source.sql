-- 119_macro_calendar_source.sql
-- Board row 525 for the macro calendar: the seeded RBA and Fed dates keep where they came from and when that
-- schedule was checked, like every other calendar row (095 added the same three columns to company_events, ipos,
-- fundamental_snapshots and market_events, but not to this table).
--
-- Writer: workers/stock_scanner/macro_calendar.py, nightly, with the service role. It writes these columns only
-- once they exist, so the nightly keeps running before this is applied. read_at is the day each schedule was
-- checked against the publisher's page (a constant beside the dates), stored at midnight UTC: the day only, never
-- the nightly run time.
-- Readers: the calendar (anon, read only), through the existing read policy. No data changes; old rows stay NULL
-- until the next nightly seed writes them. Additive, nullable, safe to re-run.

alter table public.market_calendar_events add column if not exists source_name text;
alter table public.market_calendar_events add column if not exists source_url  text;
alter table public.market_calendar_events add column if not exists read_at     timestamptz;
