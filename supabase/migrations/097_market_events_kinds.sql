-- 097_market_events_kinds.sql
-- Board row 333: market_events also records a single-name move (name_move), a drawdown from the 20-session
-- high (drawdown) and a scheduled event the day before (scheduled: a rate decision, earnings, ex-dividend).
-- A scheduled event has no direction or size, so those columns may be empty for it and only it.
-- Applied to the live database on 11 Dec 2026. Additive and safe to re-run.

alter table public.market_events drop constraint if exists market_events_kind_check;
alter table public.market_events add constraint market_events_kind_check
  check (kind in ('index_move', 'theme_move', 'name_move', 'drawdown', 'scheduled'));

alter table public.market_events alter column direction drop not null;
alter table public.market_events alter column move_pct drop not null;
alter table public.market_events alter column threshold_pct drop not null;
alter table public.market_events alter column strength drop not null;

-- A move kind must carry every figure; a scheduled event must carry its source (name and link, from 095).
-- The kinds are listed by name on purpose: a kind added later fails this check until someone writes its rule.
-- Existing rows: every row today is index_move or theme_move, written when all four figures were NOT NULL and
-- before this change; they satisfy the check by construction. To count them first, run:
--   select count(*) from public.market_events where kind in ('index_move','theme_move','name_move','drawdown')
--     and (direction is null or move_pct is null or threshold_pct is null or strength is null);   -- expect 0
alter table public.market_events drop constraint if exists market_events_figures_check;
alter table public.market_events add constraint market_events_figures_check
  check (
    (kind in ('index_move', 'theme_move', 'name_move', 'drawdown')
       and direction is not null and move_pct is not null and threshold_pct is not null and strength is not null)
    or (kind = 'scheduled' and source_name is not null and source_url is not null)
  );
