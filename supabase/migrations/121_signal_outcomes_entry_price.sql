-- The price each labelled signal was measured from, so the per-signal list on /track-record can show it.
-- Nullable and additive: existing rows start null. The nightly job re-labels the last 125 days, so rows in that
-- window get their entry price on the next run; only rows older than it stay null. Safe to apply at any time, and safe to leave unapplied: the worker retries its write without
-- entry_price, and the read route retries its read without it, so neither costs a night's rows or the page.
alter table signal_outcomes add column if not exists entry_price numeric;

-- The per-signal list reads one band newest first (signal_status = X order by signal_candle_time desc).
create index if not exists idx_signal_outcomes_status_time
on signal_outcomes(signal_status, signal_candle_time desc);
