-- Nightly retention: delete rows older than every reader of their table (DATA-ECONOMICS.md, section 6).
-- Run by nightly-maintenance.yml AFTER a successful outcome job, never before it.
--
--   psql "$URL" -f scripts/prune-old-rows.sql               # dry run: counts only (the default)
--   psql "$URL" -v apply=1 -f scripts/prune-old-rows.sql    # delete
--
-- It REFUSES to delete anything while a setup older than the signal cut-off has no measured outcome.
--
-- Output is counts only: this log is public. One transaction, so it all happens or none of it does.
\set ON_ERROR_STOP on
\if :{?apply}
\else
  \set apply 0
\endif

begin;
set local statement_timeout = '4min';

-- 380 days: the yearly review's January baseline. Never tighter - it would read a later bar silently.
create temp view prune_stock_candles as
  select c.id from public.stock_candles c
   where c.candle_time < now() - interval '380 days'
     and exists (select 1 from public.stock_candles n
                  where n.symbol = c.symbol and n.timeframe = c.timeframe and n.candle_time > c.candle_time);

-- 31 days: the 30-day threshold-alert cooldown.
create temp view prune_stock_alerts as
  select id from public.stock_alerts where created_at < now() - interval '31 days';

-- 120 days: the outcome window plus margin. Each symbol's newest signal stays whatever its age
-- (the next scan compares with it).
create temp view prune_stock_signals as
  select s.id from public.stock_signals s
   where s.created_at < now() - interval '120 days'
     and exists (select 1 from public.stock_signals n
                  where n.symbol = s.symbol and n.timeframe = s.timeframe and n.candle_time > s.candle_time);

-- Setups past that cut-off that were never measured. Any at all blocks every delete: their candles
-- and signals are the only way to measure them. Only these two statuses are ever measured.
create temp view unmeasured_setups as
  select s.id from public.stock_signals s
   where s.created_at < now() - interval '120 days'
     and s.signal_status in ('strong_setup', 'watchlist_setup')
     and not exists (select 1 from public.signal_outcomes o
                      where o.symbol = s.symbol and o.signal_candle_time = s.candle_time);

-- 30 days: nothing reads this table; a month for debugging.
create temp view prune_stock_indicators as
  select id from public.stock_indicators where created_at < now() - interval '30 days';

-- 372 days: the yearly review's benchmark baseline.
create temp view prune_market_context_snapshots as
  select id from public.market_context_snapshots where captured_at < now() - interval '372 days';

-- 90 days: market_events (migration 080) is applied by hand, so it is only touched once it exists;
-- a missing table must never fail the other five. The threads that name an older event just lose the link.
select to_regclass('public.market_events') is not null as has_events \gset
\if :has_events
  create temp view prune_market_events as
    select id from public.market_events where session_date < (now() - interval '90 days')::date;
\else
  create temp view prune_market_events as select null::text as id where false;
\endif

select 'stock_candles' as table_name, count(*) as rows_past_retention from prune_stock_candles
union all select 'stock_alerts', count(*) from prune_stock_alerts
union all select 'stock_signals', count(*) from prune_stock_signals
union all select 'stock_indicators', count(*) from prune_stock_indicators
union all select 'market_context_snapshots', count(*) from prune_market_context_snapshots
union all select 'market_events', count(*) from prune_market_events;

select count(*) as unmeasured, count(*) > 0 as blocked from unmeasured_setups \gset
\echo 'setups past the cut-off with no measured outcome:' :unmeasured

\if :apply
  \if :blocked
    do $$ begin raise exception 'refusing to delete: measure every old setup first (Outcome Backfill)'; end $$;
  \endif
  delete from public.stock_alerts where id in (select id from prune_stock_alerts);
  delete from public.stock_candles where id in (select id from prune_stock_candles);
  delete from public.stock_signals where id in (select id from prune_stock_signals);
  delete from public.stock_indicators where id in (select id from prune_stock_indicators);
  delete from public.market_context_snapshots where id in (select id from prune_market_context_snapshots);
  \if :has_events
    delete from public.market_events where id in (select id from prune_market_events);
  \endif
  \echo 'deleted'
\else
  \echo 'count only - nothing deleted'
\endif

commit;
