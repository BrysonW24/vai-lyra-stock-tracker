-- 145_signal_outcomes_before_day_fix.sql
-- A place to keep a setup's saved results as they were before the day fix of 25 December 2026.
--
-- Until then a result was read by counting hourly prices, seven to a day. A day that closed early has about
-- four, so some results were read from the next trading day. `python -m workers.stock_scanner.outcome_day_fix
-- write` corrects those, and before it changes a row it writes the row's twelve figures here, once:
--   { "kept_at": "...", "figures": { "return_5d": ..., "scan_return_5d": ..., "index_return_5d": ..., ... } }
-- so every figure can be put back exactly (the statement is in that file's header).
--
-- Null on every row until that step runs, and on every row it does not change. The nightly job does not write
-- this column, so its upsert leaves it alone. About 400 bytes a row it changes: a few thousand rows at most.
--
-- Additive + idempotent: one nullable column, no row altered, dropped or rewritten, no policy touched.
-- Safe to leave unapplied: nothing reads it but the write step, which stops and says so without it.

alter table public.signal_outcomes
  add column if not exists before_day_fix jsonb;

comment on column public.signal_outcomes.before_day_fix is
  'The row''s return, scan and index figures as saved before the day fix of 25 Dec 2026 changed how results are read (workers/stock_scanner/outcome_day_fix.py). Null where nothing was kept. Written once, never by the nightly job.';
