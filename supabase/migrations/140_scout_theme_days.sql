-- 140_scout_theme_days.sql
-- How many stories each free feed published on a day, in all and by theme (workers/scout/theme_days.py), so a
-- theme can one day be called louder than usual from real figures. scout_items is deleted after 90 days; this is kept.
--
-- One row per feed per day, and a row means the feed was read that day:
--   no row          the feed was not read, or it stopped: missing, never a quiet day
--   stories null    read, not counted yet (the nightly run counts)
--   stories 0       read and counted, and it published nothing: a quiet day
-- newest_on is the feed's newest story when it was read, so a feed that answers but has stopped publishing can be seen.
-- recounted rows were worked out afterwards from stored stories: only days the feed gave something new could be
-- proved read, so a quiet day has no row there, and a story two feeds listed then is known under one of them only. lists is the version of the word lists that counted the day: a change
-- to them must not look like a change in the news, so never compare days with different versions. When the lists change,
-- the next nightly run counts every story still stored again. Days are UTC days of publication.
--
-- A story two feeds list counts for each of them, so no feed is given a zero that is not true. The row with source_id
-- 'all' is the day's total over the feeds read that day, each story once: never add the feeds up instead.
--
-- Numbers only: no title, link or words of a publisher's are kept. Only feeds named in theme_days.py have rows.
-- No policy: only the service role reads or writes until a screen needs it. Until this is applied the worker says
-- so and carries on. Idempotent + additive.
create table if not exists public.scout_theme_days (
  day        date not null,
  source_id  text not null check (char_length(source_id) between 1 and 80),
  stories    integer check (stories >= 0),
  -- {"space-economy": 3, ...}: a story can be under more than one theme, or none.
  themes     jsonb not null default '{}'::jsonb check (jsonb_typeof(themes) = 'object'),
  newest_on  date not null,
  lists      text check (char_length(lists) between 1 and 40),
  recounted  boolean not null default false,
  primary key (day, source_id),
  constraint scout_theme_days_counted check ((stories is null) = (lists is null))
);

alter table public.scout_theme_days enable row level security;

-- Which counted feeds listed a stored story: scout_items keeps one feed per story, and which one can change from night
-- to night. Two ids and a time, no words, deleted with the story.
create table if not exists public.scout_story_feeds (
  story_id   text not null references public.scout_items(id) on delete cascade,
  source_id  text not null check (char_length(source_id) between 1 and 80),
  listed_at  timestamptz not null default now(),
  primary key (story_id, source_id)
);

alter table public.scout_story_feeds enable row level security;
