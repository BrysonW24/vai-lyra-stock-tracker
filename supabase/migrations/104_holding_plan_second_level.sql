-- 104_holding_plan_second_level.sql
-- Board row 359. A holding plan stored one price level, so a holding card could not say whether the
-- price sits inside a range the person set. This adds an OPTIONAL second level: `level` stays the first
-- (the lower end when both are set) and `level_to` is the other end of the range. Null means no range.
-- Additive and idempotent: add column if not exists. Existing rows and the app before this change are
-- unaffected; the plans route was able to retry without the column before this migration was applied.

alter table public.holding_plans add column if not exists level_to numeric;

alter table public.holding_plans drop constraint if exists holding_plans_level_to_check;
alter table public.holding_plans
  add constraint holding_plans_level_to_check check (level_to is null or (level_to > 0 and level is not null));
