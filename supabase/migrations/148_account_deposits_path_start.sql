-- 148_account_deposits_path_start.sql
-- Where a person's path started before it started again (account_deposits, 133). After "Had to skip
-- the month" or "We'll double it next month" the path to their goal starts again from what they have
-- that day (account_goals.starting_amount and started_on are written over). These two columns keep the
-- start it had before, on the month whose answer moved it, so that earlier start is history and is
-- not lost. Null on every other month.
--
-- Two nullable columns, about 12 bytes on the months they are used. Nothing reads them but
-- /api/account/goal/deposits and the two goal screens. No job reads them and nothing is sent from them.
-- The table's owner-only row access already covers them: a person reads and writes their own rows only.
-- Clearing their months removes these with the rest, as they asked.
--
-- Idempotent + additive: no existing column or row is altered, dropped or rewritten. Every existing
-- row has null in both, which reads exactly as it did before. A second run changes nothing.
--
-- Until this is applied the app reads the months without the columns and does not start a path again
-- at all (its earlier start could not be kept), so the order of applying this and deploying the code
-- does not matter.

alter table public.account_deposits
  add column if not exists path_start_amount numeric
  check (path_start_amount is null or (path_start_amount >= 0 and path_start_amount <= 2000000000000));

alter table public.account_deposits
  add column if not exists path_start_on date;

comment on column public.account_deposits.path_start_amount is
  'The amount their path started from before this month''s answer started it again, in `currency`. Null: this month did not move the path. Written by /api/account/goal/deposits.';
comment on column public.account_deposits.path_start_on is
  'The day their path started before this month''s answer started it again. Null: this month did not move the path. Written by /api/account/goal/deposits.';
