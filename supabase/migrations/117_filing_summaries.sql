-- 117_filing_summaries.sql
-- A short, checked summary of one SEC filing from a company Lyra scans, written by an open model from the
-- filing itself (workers/filing_summaries/filing_summary.py). One row per filing, keyed by its EDGAR
-- accession number. Each line carries the verbatim passage it was taken from, so the screen can show it.
--
-- Only new filings get a row: at most 12 a night, nothing older than 7 days, no backfill. A filing whose
-- summary does not pass the guard and the judge gets no row at all, and the screen links to EDGAR as before.
-- About 3 KB a row; ~2 filings a day (~0.2 MB a month), 12 a night at the most (~1.5 MB a month).
--
-- Readers: the /filings screen (anon and signed-in, read only). Writer: the worker, with the service role,
-- which bypasses row level security, so no write policy is created. Nothing is deleted here.
-- Apply BEFORE the workflow's first scheduled run writes; until then the worker exits with a notice.

create table if not exists public.filing_summaries (
  accession text primary key,
  symbol text not null,
  form text not null,
  filed date not null,
  edgar_url text not null,
  -- [{"text": "...", "quote": "..."}]: 2 to 6 lines, each with the passage it came from.
  lines jsonb not null,
  writer_model text not null,
  judge_model text not null,
  -- false when the chain had only one model, so the judge was the writer: the screen must not call it independent.
  judge_independent boolean not null,
  prompt_version text not null,
  -- when the filing was read from EDGAR, and when the summary was stored.
  read_at timestamptz not null,
  written_at timestamptz not null default now(),
  constraint filing_summaries_lines_count check (
    jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 2 and 6
  )
);

create index if not exists idx_filing_summaries_symbol_filed on public.filing_summaries (symbol, filed desc);

alter table public.filing_summaries enable row level security;
drop policy if exists filing_summaries_read on public.filing_summaries;
create policy filing_summaries_read on public.filing_summaries for select to anon, authenticated using (true);
