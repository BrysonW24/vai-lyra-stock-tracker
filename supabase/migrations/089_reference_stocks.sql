-- 089_reference_stocks.sql
-- One reference stock list (board row 442): symbol, name, exchange, currency, market cap and website
-- domain for US and ASX names, rebuilt weekly from Finnhub by workers/reference_stocks. It feeds the
-- ticker type-ahead, company logos and company-size sorting. Market facts only, never an account:
-- anyone may read, only the service role writes. Idempotent + additive (safe to re-run). Applied to the
-- live database on 10 Dec 2026 (by hand); before that the app fell back to a small bundled seed.

create table if not exists public.reference_stocks (
  -- The symbol as Yahoo and the scanner write it: "NVDA", "CBA.AX".
  symbol text primary key,
  name text not null,
  exchange text not null,
  currency text,
  country text,
  -- In millions of the listing currency, as Finnhub reports it. Null when Finnhub has none.
  market_cap_m numeric,
  -- The company's own website host, for its logo ("commbank.com.au"). Null when unknown.
  domain text,
  industry text,
  -- When this row was last profiled; the weekly job refreshes the oldest first.
  profiled_at timestamptz not null default now()
);
create index if not exists idx_reference_stocks_cap on public.reference_stocks (market_cap_m desc nulls last);
create index if not exists idx_reference_stocks_profiled on public.reference_stocks (profiled_at);

alter table public.reference_stocks enable row level security;
drop policy if exists reference_stocks_read on public.reference_stocks;
create policy reference_stocks_read on public.reference_stocks for select to anon, authenticated using (true);
-- No write policies: the service role only.
