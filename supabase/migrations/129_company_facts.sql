-- 129_company_facts.sql
-- The stock page's facts about a company, one small row a fact: what it does, who runs it, where it sits, and
-- twelve months of insider buying and selling as monthly totals (workers/company_facts, .github/workflows/company-facts.yml).
--
-- Why a table: each comes from a slow public source (SEC, Wikidata, Wikimedia) that is never read at page load.
--
-- value null means "looked, and nothing was certain enough to show": the page draws no card. Every value carries the
-- link to its source, the day it is true as of, and when it was read, so the reader (src/lib/ingestion/company-facts.ts)
-- can leave out a fact older than its source allows.
--
-- Small on purpose: at most four rows a company, replaced in place, so it does not grow with time. Links that an id gives
-- back (Wikidata, Wikipedia, Commons, the licence) are kept as the id, and the type is json, not jsonb: jsonb took 60%
-- more room for the insider totals, and nothing here is searched inside except the industry code. Insider trades are
-- kept as totals by month and by role class (officer, director, large owner), never as a person. The one person named is
-- the chief executive, a public officer, and only when SEC filings and Wikidata agree. Public facts, so anyone may read;
-- only the service role writes. Until this is applied the worker prints a notice and stops. Idempotent + additive.
create table if not exists public.company_facts (
  symbol      text not null check (char_length(symbol) between 1 and 12),
  fact        text not null check (fact in ('does', 'runs', 'sits', 'insiders')),
  value       json check (value is null or octet_length(value::text) <= 2600),
  source_url  text check (source_url like 'https://%'),
  as_of       date,
  read_at     timestamptz not null default now(),
  primary key (symbol, fact),
  constraint company_facts_sourced check (value is null or (source_url is not null and as_of is not null))
);

alter table public.company_facts enable row level security;
drop policy if exists company_facts_read on public.company_facts;
create policy company_facts_read on public.company_facts for select to anon, authenticated using (true);
-- No write policies: the service role only.
