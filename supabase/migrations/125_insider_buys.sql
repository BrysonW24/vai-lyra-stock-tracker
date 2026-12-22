-- 125_insider_buys.sql
-- Open-market purchases by a company's own insiders, one row a filing, from SEC EDGAR Form 4
-- (workers/insider_buys). Purchases only: they are rare and are the trades the evidence is about.
--
-- Why a table: the ticker page reads Form 4 live, which cannot say whether several insiders bought in the same
-- fortnight across every scanned name, or show later whether that helped.
--
-- Small on purpose: about 250 bytes a row and, at the 99 scanned names, likely a few hundred rows a year (an estimate:
-- large technology companies' insiders mostly sell). The buyer is SEC's number for them, not a name. Public filings,
-- so anyone may read; only the service role writes. Until this is applied the worker and the crossover job skip it.
-- Idempotent + additive.
create table if not exists public.insider_buys (
  accession   text primary key check (accession ~ '^[0-9]{10}-[0-9]{2}-[0-9]{6}$'),
  symbol      text not null,
  owner_cik   bigint,
  role        text not null check (role in ('officer', 'director', 'large owner', 'other')),
  traded_on   date,
  filed_on    date not null,
  shares      numeric not null check (shares > 0),
  value_usd   numeric not null check (value_usd >= 0),
  -- Made under a plan set in advance (Rule 10b5-1): kept, but not counted as a fresh decision.
  planned     boolean not null default false,
  source_url  text not null check (source_url like 'https://www.sec.gov/%'),
  read_at     timestamptz not null default now()
);
create index if not exists idx_insider_buys_filed on public.insider_buys (filed_on desc);

alter table public.insider_buys enable row level security;
drop policy if exists insider_buys_read on public.insider_buys;
create policy insider_buys_read on public.insider_buys for select to anon, authenticated using (true);
-- No write policies: the service role only.
