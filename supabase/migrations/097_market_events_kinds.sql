-- 097_market_events_kinds.sql
-- Board row 333: market_events also records a single-name move (name_move), a drawdown from the 20-session
-- high (drawdown) and a scheduled event the day before (scheduled: a rate decision, earnings, ex-dividend).
-- A scheduled event has no direction or size, so those columns may be empty for it and only it.
-- NOT APPLIED. Additive and safe to re-run.

alter table public.market_events drop constraint if exists market_events_kind_check;
alter table public.market_events add constraint market_events_kind_check
  check (kind in ('index_move', 'theme_move', 'name_move', 'drawdown', 'scheduled'));

alter table public.market_events alter column direction drop not null;
alter table public.market_events alter column move_pct drop not null;
alter table public.market_events alter column threshold_pct drop not null;
alter table public.market_events alter column strength drop not null;

-- The move kinds still must carry every figure; only a scheduled event may leave them empty.
alter table public.market_events drop constraint if exists market_events_figures_check;
alter table public.market_events add constraint market_events_figures_check
  check (kind = 'scheduled' or (direction is not null and move_pct is not null and threshold_pct is not null and strength is not null));
