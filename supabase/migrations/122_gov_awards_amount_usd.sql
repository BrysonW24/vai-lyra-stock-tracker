-- 122: government awards keep their amount as a number, so this week's new US contracts can be listed by size
-- (the Telegram reads). Additive and safe to run twice. Rows written before this have no number.
alter table public.gov_awards add column if not exists amount_usd numeric;
create index if not exists idx_gov_awards_kind_date on public.gov_awards (kind, award_date desc);
