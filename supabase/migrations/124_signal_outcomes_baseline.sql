-- What simply holding returned over each setup's own window, so the track record can say whether the score beat it:
-- the average of every US name Lyra scans, and the Nasdaq-100 through the QQQ fund. Percent, prices only.
-- Nullable and additive: existing rows start null. The nightly job fills the last 125 days; run Outcome Backfill once
-- for older rows. Safe to leave unapplied: the worker and /api/track-record both retry without these columns.
alter table signal_outcomes
  add column if not exists scan_return_1d numeric,
  add column if not exists scan_return_5d numeric,
  add column if not exists scan_return_20d numeric,
  add column if not exists scan_return_60d numeric,
  add column if not exists index_return_1d numeric,
  add column if not exists index_return_5d numeric,
  add column if not exists index_return_20d numeric,
  add column if not exists index_return_60d numeric;
