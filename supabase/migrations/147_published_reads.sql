-- 147_published_reads.sql
-- A copy of each published market read (the Updates page's read), one row per US session.
--
-- Why: the published read lived only in the shared cache (Upstash). On 25 Dec 2026 that store stopped
-- answering and the Updates page had nothing to show: a server keeps the last read it loaded in its
-- own memory, and a fresh server has none. The publish route now also writes the read here, and the
-- page reads the newest row only when the store does not answer (src/lib/updates/saved-read.ts).
--
-- What a row holds: the read exactly as it was published (its session, its figures blocks, the
-- written text or the line saying why there is none, the writer's label, the published time). It is
-- the same for every reader: no account, no chat, no holding, nothing personal.
--
-- One row per session, replaced when that session's read is published again, so about 250 small
-- rows a year. Nothing prunes it. Service role only: no policy is created.
-- Idempotent + additive. Until it is applied the copy is refused, the publish carries on as before
-- and the page has no saved read to fall back on.
create table if not exists public.published_reads (
  session_day date primary key,
  read jsonb not null,
  published_at timestamptz not null,
  saved_at timestamptz not null default now()
);

alter table public.published_reads enable row level security;
-- No policies: the service role only.
