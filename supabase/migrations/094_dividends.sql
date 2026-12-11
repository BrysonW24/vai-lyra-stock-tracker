-- 094_dividends.sql
-- Board row 524 (dividends were the one source with no feed at all). One row per name per ex-dividend
-- date, read nightly from the price provider's dividend history (no key, no cost). Every row keeps where
-- it came from and when it was read (row 525): source_name, source_url, read_at.
-- Applied to the live database on 11 Dec 2026. Safe to re-run.

create table if not exists public.dividends (
  symbol      text not null,
  ex_date     date not null,
  amount      numeric not null check (amount > 0),
  -- The listing currency as the provider reports it (GBp is pence, not pounds).
  currency    text,
  source_name text not null,
  source_url  text not null,
  read_at     timestamptz not null default now(),
  primary key (symbol, ex_date)
);

create index if not exists idx_dividends_ex_date on public.dividends (ex_date desc);

alter table public.dividends enable row level security;
drop policy if exists dividends_read on public.dividends;
create policy dividends_read on public.dividends for select to anon, authenticated using (true);
-- No write policies: the service role only.
