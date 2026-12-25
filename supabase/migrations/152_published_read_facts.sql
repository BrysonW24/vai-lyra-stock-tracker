-- 152_published_read_facts.sql
-- A copy of the session facts each market read is written from, one row per US session.
--
-- Why: migration 147 keeps a copy of each published read for a day the shared cache does not answer.
-- That was half of it. The facts a read is checked against lived only in that cache, so with the cache
-- away no read could be published at all (the publish route checks the writer's hash against the facts
-- the app served), and the saved read had no figures to draw. This keeps the facts here as well, so a
-- publish and the Updates page both work with the cache away. The cache stays the first place read:
-- these rows are read only when it does not answer, or when it answers and holds nothing for a session.
--
-- What a row holds: public market data, the same for every reader. For each listed name, its group,
-- its score and status at the session's close and the close before, and those two closing prices.
-- No account, no chat, no holding, no watchlist, nothing personal.
--
-- Size and keeping: one row per session, about 60 KB (about 170 names at about 350 bytes each). The
-- app deletes rows more than 30 days older than the session it is saving, each time it saves one, so
-- the table holds about 22 rows, under 2 MB. 30 days because nothing reads older facts: a writer
-- catches up at most a few sessions, and the page draws only the newest read's.
--
-- Service role only: row security is on and no policy is created.
-- Idempotent + additive. Until it is applied every read and write of it is refused, the app carries
-- on as before, and a day with the cache away has no facts to fall back on.
create table if not exists public.published_read_facts (
  session_day date primary key,
  facts jsonb not null,
  facts_hash text not null,
  computed_at timestamptz not null,
  saved_at timestamptz not null default now()
);

alter table public.published_read_facts enable row level security;
-- No policies: the service role only.
