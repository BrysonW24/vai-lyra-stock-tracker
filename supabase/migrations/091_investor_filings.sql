-- 091_investor_filings.sql
-- The Investor Radar's positions, read from each manager's own SEC 13F-HR filing by
-- workers/investor_filings (board row 391). One row per manager per quarter: the real filing date,
-- the quarter end, and the largest share positions with what changed since the quarter before.
-- Share lines are kept apart from option lines, which are never added into a weight. Public filings
-- only: anyone may read, only the service role writes. Idempotent + additive (safe to re-run).
-- Applied to the live database on 10 Dec 2026 (by hand); before that the page kept its hand-typed list, labelled as such.

create table if not exists public.investor_filings (
  manager_id text not null,
  period_end date not null,
  cik text not null,
  accession text not null,
  form text not null,
  filing_date date not null,
  -- Sum of the share lines (not options, not bonds), in US dollars. The base for every weight.
  shares_value_usd numeric not null,
  -- Largest share positions: [{symbol, name, cusip, shares, value_usd, weight_pct, action, prev_shares}]
  positions jsonb not null default '[]'::jsonb,
  -- Option lines on the same issuers, never in a weight: [{symbol, name, kind, value_usd, pct_of_shares_book}]
  options jsonb not null default '[]'::jsonb,
  fetched_at timestamptz not null default now(),
  primary key (manager_id, period_end)
);
create index if not exists idx_investor_filings_filed on public.investor_filings (filing_date desc);

alter table public.investor_filings enable row level security;
drop policy if exists investor_filings_read on public.investor_filings;
create policy investor_filings_read on public.investor_filings for select to anon, authenticated using (true);
-- No write policies: the service role only.
