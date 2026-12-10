-- 102_repair_person_id_and_level_date.sql - board row 9. The nightly schema-drift check reports two columns
-- missing from the live database: briefing_subscribers.person_id and watchlist_items.target_price_set_at.
-- Both are defined by migrations already in the repo (069 and 086) that were never applied there, so this
-- migration restates only those two columns and what the second needs, so one paste repairs the drift.
-- Additive, idempotent, safe to re-run, and a no-op where 069 / 086 were applied.
--
-- ORDER: if public.people does not exist, apply 069_people_and_identities.sql FIRST. The person_id statement
-- below then fails loudly ("relation public.people does not exist") instead of skipping, which is the point:
-- the code expects the whole person record (069, 070, 078), not just the column.

-- 1. briefing_subscribers.person_id (from 069). Nothing here fills it: link_identity() and the backfill
--    (scripts/backfill-circle-members.mjs) do that.
alter table public.briefing_subscribers
  add column if not exists person_id uuid references public.people(id) on delete cascade;

-- 2. watchlist_items.target_price_set_at (from 086), with its stamping trigger so every writer gets the same date.
alter table public.watchlist_items add column if not exists target_price_set_at timestamptz;

create or replace function public.stamp_target_price_set_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.target_price is distinct from old.target_price then
    new.target_price_set_at := case when new.target_price is null then null else now() end;
  end if;
  return new;
end;
$$;

drop trigger if exists watchlist_items_target_price_set_at on public.watchlist_items;
create trigger watchlist_items_target_price_set_at
  before insert or update of target_price on public.watchlist_items
  for each row execute function public.stamp_target_price_set_at();
