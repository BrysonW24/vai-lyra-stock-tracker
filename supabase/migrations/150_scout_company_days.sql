-- 150_scout_company_days.sql
-- How many stories named a company on a day, by feed (workers/scout/company_days.py), so "News this week" on a
-- stock's page can set this week against the company's own usual week. scout_items is deleted after 90 days; the
-- counts are kept.
--
-- scout_company_days has one row per feed per day, and only for a day scout_theme_days (migration 140) says that feed
-- was read and counted:
--   no row            the feed was not read or not counted that day: missing, never a quiet day
--   companies {}      read and counted, and no counted company was named
-- The row with source_id 'all' is the day's total over the feeds read, each story once: never add the feeds up.
-- lists is the version of the names and word lists that counted the day; days under two versions are never added
-- together, and the first night under a changed list counts every story still stored again. Days are UTC days of
-- publication. Only the feeds in src/lib/news/counted-feeds.json have rows.
--
-- Rows: scout_company_days takes at most 5 a day (one per counted feed and the day's total), about 1,800 a year, and
-- is kept. scout_story_companies takes one per stored story from a counted feed, about 5 a day today (437 stories in
-- 90 days), and each row is deleted with its story when the nightly prune removes it at 90 days (on delete cascade).
-- Neither table holds anything about a reader: no account, holding or watched name, only the public list's symbols.
--
-- Numbers only: no title, link or words of a publisher's are kept. No policy on either table: the server reads them
-- with the service role. Until this is applied the worker says so and carries on. Idempotent + additive: no existing
-- table or row is changed.
create table if not exists public.scout_company_days (
  day        date not null,
  source_id  text not null check (char_length(source_id) between 1 and 80),
  -- {"FTNT": 2, ...}: a story can name more than one company, or none.
  companies  jsonb not null default '{}'::jsonb check (jsonb_typeof(companies) = 'object'),
  lists      text not null check (char_length(lists) between 1 and 40),
  primary key (day, source_id)
);

alter table public.scout_company_days enable row level security;

-- Which counted companies a stored story names, so a page can list the week's stories. Symbols and two short
-- values, no words, deleted with the story.
create table if not exists public.scout_story_companies (
  story_id    text primary key references public.scout_items(id) on delete cascade,
  symbols     text[] not null default '{}',
  lists       text not null check (char_length(lists) between 1 and 40),
  counted_at  timestamptz not null default now()
);

create index if not exists idx_scout_story_companies_symbols on public.scout_story_companies using gin (symbols);

alter table public.scout_story_companies enable row level security;
