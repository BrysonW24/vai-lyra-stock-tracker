-- When the reader set the price level on a watched name, so the level alert can say so.
-- Stamped by the database, so every writer (app, Telegram /level) gets the same answer. Levels set
-- before this migration have no date and the alert keeps its earlier wording.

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
