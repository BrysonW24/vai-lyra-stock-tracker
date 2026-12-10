-- 095_source_provenance.sql
-- Board row 525: every stored row from every source keeps where it came from and when it was read, so
-- any figure or item can link back to the original. Adds source_name, source_url, read_at to the four
-- tables that had none, and stores government awards (they were fetched live and never kept).
-- Old rows stay NULL (their origin was never recorded; they are not back-filled with a guess).
-- Applied live (checked 11 Dec 2026: the three columns exist on all four tables, and gov_awards exists). Safe to re-run.

alter table public.company_events        add column if not exists source_name text;
alter table public.company_events        add column if not exists source_url  text;
alter table public.company_events        add column if not exists read_at     timestamptz;

alter table public.ipos                  add column if not exists source_name text;
alter table public.ipos                  add column if not exists source_url  text;
alter table public.ipos                  add column if not exists read_at     timestamptz;

alter table public.fundamental_snapshots add column if not exists source_name text;
alter table public.fundamental_snapshots add column if not exists source_url  text;
alter table public.fundamental_snapshots add column if not exists read_at     timestamptz;

alter table public.market_events         add column if not exists source_name text;
alter table public.market_events         add column if not exists source_url  text;
alter table public.market_events         add column if not exists read_at     timestamptz;

-- Government awards, kept as read (USAspending today; AusTender and others by the same shape).
create table if not exists public.gov_awards (
  id          text primary key,            -- the award's own id, e.g. usa-lmt-<award id>
  region      text not null,
  kind        text not null,
  agency      text not null,
  recipient   text not null,
  tickers     text[] not null default '{}',
  theme       text,
  amount_text text not null,               -- as formatted with its own currency
  award_date  date,
  summary     text,
  source_name text not null,
  source_url  text not null,               -- the award's own record where the source gave an id
  read_at     timestamptz not null default now()
);
create index if not exists idx_gov_awards_date on public.gov_awards (award_date desc);
create index if not exists idx_gov_awards_tickers on public.gov_awards using gin (tickers);

alter table public.gov_awards enable row level security;
drop policy if exists gov_awards_read on public.gov_awards;
create policy gov_awards_read on public.gov_awards for select to anon, authenticated using (true);
-- No write policies: the service role only.
