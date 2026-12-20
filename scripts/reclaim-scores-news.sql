-- One-off, by hand, after the founder's yes and after PRUNE_SCORES_NEWS has deleted (18 Dec 2026 audit).
-- NOT a migration and not run by any workflow.
--
-- A DELETE leaves its space in the table for new rows to reuse, so pg_database_size (what the nightly
-- data-economics gate reads) does not fall. VACUUM FULL rewrites each table without the dead rows and
-- returns the space. While it runs it holds an ACCESS EXCLUSIVE lock on that table: the scanner's
-- upsert into stock_signal_scores and the news worker's insert into ticker_news_map wait for it.
-- Run it outside a scan (not on the hour, US market hours) - each table is under 60 MiB, so seconds.
--
--   psql "$URL" -X -f scripts/reclaim-scores-news.sql
--
-- VACUUM cannot run inside a transaction block, so there is no begin/commit here.
\set ON_ERROR_STOP on

select 'before' as at, pg_size_pretty(pg_database_size(current_database())) as database,
       pg_size_pretty(pg_total_relation_size('public.stock_signal_scores')) as stock_signal_scores,
       pg_size_pretty(pg_total_relation_size('public.ticker_news_map')) as ticker_news_map;

set statement_timeout = '10min';
vacuum (full, analyze) public.stock_signal_scores;
vacuum (full, analyze) public.ticker_news_map;

select 'after' as at, pg_size_pretty(pg_database_size(current_database())) as database,
       pg_size_pretty(pg_total_relation_size('public.stock_signal_scores')) as stock_signal_scores,
       pg_size_pretty(pg_total_relation_size('public.ticker_news_map')) as ticker_news_map;
