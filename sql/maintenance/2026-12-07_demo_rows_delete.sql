-- Remove the sample rows the demo providers wrote to production in July 2026, which the app shows as
-- real (/ipos lists Stripe and Discord as recent listings). The workers no longer save demo data
-- (tests/test_nightly_intake.py). THIS FILE DELETES. One statement, so it is all or nothing.
--
-- Expected on 2026-12-07: ipos 12, company_events 21, fundamental_snapshots 91,
-- valuation_metrics 221, hype_scores 15, event_risks 206.

with d_ipos as (
  delete from public.ipos where (symbol, ipo_date::date) in (
    ('ARM', date '2023-09-14'),
    ('CRWV', date '2025-03-28'),
    ('RDDT', date '2024-03-21'),
    ('DBRX', date '2026-09-15'),
    ('STRP', date '2026-11-01'),
    ('CNVA', date '2026-10-20'),
    ('CBRS', date '2026-08-12'),
    ('DISC', date '2026-12-05'),
    ('CHYM', date '2026-07-30'),
    ('PLAI', date '2026-11-18'),
    ('GENS', date '2026-09-30'),
    ('NETS', date '2026-10-08'))
  returning 1),
d_company_events as (
  delete from public.company_events where event_id in (
    'macro-fomc-20260604',
    'earnings-nvda-20260605',
    'earnings-amd-20260606',
    'earnings-crm-20260606',
    'macro-cpi-20260609',
    'earnings-msft-20260610',
    'earnings-aapl-20260611',
    'conference-computex-20260610',
    'earnings-adbe-20260612',
    'macro-nfp-20260613',
    'earnings-snow-20260613',
    'earnings-now-20260615',
    'product-launch-panw-20260617',
    'earnings-crwd-20260618',
    'macro-options-expiry-20260620',
    'earnings-ddog-20260619',
    'earnings-avgo-20260620',
    'investor-day-msft-20260621',
    'macro-fomc-minutes-20260625',
    'conference-tesla-ai-20260626',
    'macro-cpi-final-20260628')
  returning 1),
d_fundamental_snapshots as (
  delete from public.fundamental_snapshots where symbol in ('AAPL', 'AMD', 'AMZN', 'AVGO', 'CRM', 'CRWD', 'GOOGL', 'META', 'MSFT', 'NOW', 'NVDA', 'PANW', 'SNOW')
    and snapshot_date < date '2026-07-28'
  returning 1),
d_valuation_metrics as (
  delete from public.valuation_metrics where symbol in ('AAPL', 'AMD', 'AMZN', 'AVGO', 'CRM', 'CRWD', 'GOOGL', 'META', 'MSFT', 'NOW', 'NVDA', 'PANW', 'SNOW')
    and snapshot_date < date '2026-07-28'
  returning 1),
d_hype_scores as (
  delete from public.hype_scores where computed_at < date '2026-07-28'
  returning 1),
d_event_risks as (
  delete from public.event_risks where risk_date::text < '2026-07-28'
  returning 1)
select 'ipos' as table_name, count(*) as deleted from d_ipos
union all
select 'company_events' as table_name, count(*) as deleted from d_company_events
union all
select 'fundamental_snapshots' as table_name, count(*) as deleted from d_fundamental_snapshots
union all
select 'valuation_metrics' as table_name, count(*) as deleted from d_valuation_metrics
union all
select 'hype_scores' as table_name, count(*) as deleted from d_hype_scores
union all
select 'event_risks' as table_name, count(*) as deleted from d_event_risks;
