-- Nightly retention: delete rows older than every reader of their table (DATA-ECONOMICS.md, section 6).
-- Run by nightly-maintenance.yml AFTER a successful outcome job, never before it.
--
--   psql "$URL" -f scripts/prune-old-rows.sql               # dry run: counts only (the default)
--   psql "$URL" -v apply=1 -f scripts/prune-old-rows.sql    # delete (the six held rules)
--   psql "$URL" -v apply_trim=1 -f scripts/prune-old-rows.sql   # delete (the two audited 18 Dec, own switch)
--   psql "$URL" -v apply_thin=1 -f scripts/prune-old-rows.sql   # empty two columns of old setups (own switch)
--
-- It REFUSES to delete anything while a setup older than the signal cut-off has no measured outcome and
-- still could be measured (a setup that never can be does not count - see unmeasured_setups).
--
-- Output is counts only: this log is public. One transaction, so it all happens or none of it does.
\set ON_ERROR_STOP on
\if :{?apply}
\else
  \set apply 0
\endif
-- The two rules audited on 18 Dec 2026 (stock_signal_scores, ticker_news_map) have their own switch,
-- PRUNE_SCORES_NEWS, so they can run on their own. The unmeasured-setup block guards
-- candles and signals; these two tables measure nothing, so with PRUNE_OLD_ROWS off (it is on since 10 Dec 2026) it does not hold
-- them back. With both switches on, a block still stops the whole run (one transaction), these included.
\if :{?apply_trim}
\else
  \set apply_trim 0
\endif
-- THIN_OLD_SIGNALS (founder yes, 21 Dec 2026): empties two columns of old stock_signals rows. No row is deleted.
\if :{?apply_thin}
\else
  \set apply_thin 0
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

-- stock_signals, split by status (audit 18 Dec 2026, DATA-ECONOMICS.md section 6):
--   * setups (strong_setup, watchlist_setup): 125 days - outcome labelling reads setups 125 days back
--     (outcome_job.py LOOKBACK_DAYS) and crossover 81 (crossover/main.py BASELINE_DAYS + 1);
--   * every other status: 8 days - read only as each symbol's latest rows or the digest's 7-day snapshot;
--   * each symbol's newest 8 rows per timeframe are kept whatever their age or status - the daily read
--     takes the newest 8 (daily_read.py SIGNALS_PER_TICKER: a session plus the previous close) and the
--     next scan compares with the newest.
-- The unmeasured-setup block below is unchanged: it still refuses every delete while a setup older than
-- 120 days could be measured and is not, so no setup is deleted before it has its outcome.
create temp view prune_stock_signals as
  select r.id from (
    select s.id, s.signal_status, s.created_at,
           row_number() over (partition by s.symbol, s.timeframe order by s.candle_time desc) as newest
      from public.stock_signals s
  ) r
   where r.newest > 8
     and (   (r.signal_status in ('strong_setup', 'watchlist_setup') and r.created_at < now() - interval '125 days')
          or (coalesce(r.signal_status, '') not in ('strong_setup', 'watchlist_setup') and r.created_at < now() - interval '8 days'));

-- Setups past that cut-off that were never measured AND still can be. Any at all blocks every delete:
-- their candles and signals are the only way to measure them. Only these two statuses are ever
-- measured, and outcome_job.py measures a setup only when its entry candle exists with a close and at
-- least MIN_BARS_TO_LABEL (7) later candles follow it. A setup with neither can never be measured
-- (a delisted name, a missing bar), so it must not hold every delete back for good: it is counted
-- separately below, in the log, and nothing else.
create temp view unmeasured_setups as
  select s.id from public.stock_signals s
   where s.created_at < now() - interval '120 days'
     and s.signal_status in ('strong_setup', 'watchlist_setup')
     and not exists (select 1 from public.signal_outcomes o
                      where o.symbol = s.symbol and o.signal_candle_time = s.candle_time)
     and exists (select 1 from public.stock_candles e
                  where e.symbol = s.symbol and e.timeframe = s.timeframe
                    and e.candle_time = s.candle_time and e.close is not null)
     and (select count(*) from (select 1 from public.stock_candles a
                                 where a.symbol = s.symbol and a.timeframe = s.timeframe
                                   and a.candle_time > s.candle_time
                                 limit 7) later) >= 7;

-- The ones that can never be measured: reported, never blocking.
create temp view unmeasurable_setups as
  select s.id from public.stock_signals s
   where s.created_at < now() - interval '120 days'
     and s.signal_status in ('strong_setup', 'watchlist_setup')
     and not exists (select 1 from public.signal_outcomes o
                      where o.symbol = s.symbol and o.signal_candle_time = s.candle_time)
     and s.id not in (select id from unmeasured_setups);

-- 10 days on published_at: news_items is read 30 hours back (circle/send-edition.ts), from the previous
-- US close (market-story/server-load.ts) and as the newest 120 (intelligence-live.ts). The nightly fetch
-- reads 7 days and inserts with ignore-duplicates on (headline, source), so 10 is past a straight refetch.
-- ticker_news_map.news_id cascades: a deleted story takes its tags, which its own 10-day rule would take.
create temp view prune_news_items as
  select id from public.news_items where published_at < now() - interval '10 days';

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

-- 30 days: no reader on main (audit 18 Dec 2026: only the writer, supabase_repo.py:306; no view, function
-- or foreign key depends on it). The month is room for a re-audit or a signal-quality retune.
create temp view prune_stock_signal_scores as
  select id from public.stock_signal_scores where created_at < now() - interval '30 days';

-- 10 days on published_at: the one display reader (intelligence-live.ts:151) only looks up the newest 120
-- news_items, under a day. The nightly fetches 7 days of news (intelligence_worker/main.py:60) and
-- inserts with ignore-duplicates, so a link deleted inside 7 days would come straight back: 10 is past it.
create temp view prune_ticker_news_map as
  select id from public.ticker_news_map where published_at < now() - interval '10 days';

-- The reasons and indicator readings of rows older than 8 days and outside each symbol's newest 8 per
-- timeframe (DATA-ECONOMICS.md section 13). No reader takes them from a row that old: outcome labelling reads
-- plain columns, everything else the newest rows. Emptied for good; the row, its score and status stay.
create temp view thin_stock_signals as
  select r.id from (
    select s.id, s.created_at, s.explanation is not null or s.raw_payload is not null as has_text,
           row_number() over (partition by s.symbol, s.timeframe order by s.candle_time desc) as newest
      from public.stock_signals s
  ) r
   where r.newest > 8 and r.created_at < now() - interval '8 days' and r.has_text;

select 'stock_candles' as table_name, count(*) as rows_past_retention from prune_stock_candles
union all select 'stock_alerts', count(*) from prune_stock_alerts
union all select 'stock_signals', count(*) from prune_stock_signals
union all select 'stock_indicators', count(*) from prune_stock_indicators
union all select 'news_items', count(*) from prune_news_items
union all select 'market_context_snapshots', count(*) from prune_market_context_snapshots
union all select 'market_events', count(*) from prune_market_events
union all select 'stock_signal_scores', count(*) from prune_stock_signal_scores
union all select 'ticker_news_map', count(*) from prune_ticker_news_map;

select count(*) as unmeasured, count(*) > 0 as blocked from unmeasured_setups \gset
\echo 'setups past the cut-off with no measured outcome:' :unmeasured
select count(*) as unmeasurable from unmeasurable_setups \gset
\echo 'of the rest, setups that can never be measured (ignored):' :unmeasurable

\if :apply
  \if :blocked
    do $$ begin raise exception 'refusing to delete: measure every old setup first (Outcome Backfill)'; end $$;
  \endif
  delete from public.stock_alerts where id in (select id from prune_stock_alerts);
  delete from public.stock_candles where id in (select id from prune_stock_candles);
  delete from public.stock_signals where id in (select id from prune_stock_signals);
  delete from public.stock_indicators where id in (select id from prune_stock_indicators);
  delete from public.news_items where id in (select id from prune_news_items);
  delete from public.market_context_snapshots where id in (select id from prune_market_context_snapshots);
  \if :has_events
    delete from public.market_events where id in (select id from prune_market_events);
  \endif
  \echo 'deleted'
\else
  \echo 'count only - nothing deleted'
\endif

\if :apply_trim
  delete from public.stock_signal_scores where id in (select id from prune_stock_signal_scores);
  delete from public.ticker_news_map where id in (select id from prune_ticker_news_map);
  \echo 'trimmed scores and news links'
\else
  \echo 'scores and news links: count only - nothing deleted'
\endif

select count(*) as thinnable from thin_stock_signals \gset
\echo 'old signal rows with reasons or readings to empty:' :thinnable
\if :apply_thin
  update public.stock_signals set explanation = null, raw_payload = null where id in (select id from thin_stock_signals);
  \echo 'emptied'
\else
  \echo 'old signal text: count only - nothing emptied'
\endif

commit;
