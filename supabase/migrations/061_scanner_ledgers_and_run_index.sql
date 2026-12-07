-- 061: three scanner tables that no migration created, the missing index on the run ledger, and
-- the universe tickers that no longer mean the company they name.
--
-- signal_outcomes, valuation_metrics and market_context_snapshots existed only in
-- sql/_apply_all_scanner_schema.sql. A project set up from supabase/migrations/ alone never got
-- them, and the workers and pages that use them failed there. The shapes below are the ones
-- production already has, so on production this creates nothing.
--
-- RLS: these are global market research with no user_id. Anyone may read; only the service-role
-- worker writes (it bypasses RLS). Earlier policy migrations (030/032) skip tables that do not
-- exist yet, which on a fresh project these did not - hence the policies here.
--
-- Idempotent. Safe to re-run.

create table if not exists public.signal_outcomes (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  signal_candle_time timestamptz not null,
  signal_type text not null,
  signal_status text not null,
  signal_score numeric not null,
  return_1d numeric,
  return_5d numeric,
  return_20d numeric,
  return_60d numeric,
  max_upside_pct numeric,
  max_drawdown_pct numeric,
  sample_horizon_bars jsonb,
  created_at timestamptz default now(),
  unique (symbol, signal_candle_time, signal_type, signal_status)
);
create index if not exists idx_signal_outcomes_symbol_time on public.signal_outcomes (symbol, signal_candle_time desc);
create index if not exists idx_signal_outcomes_type_status on public.signal_outcomes (signal_type, signal_status);
create index if not exists idx_signal_outcomes_score on public.signal_outcomes (signal_score desc);

create table if not exists public.valuation_metrics (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  snapshot_date timestamptz not null,
  ev_to_ebitda numeric,
  price_to_sales numeric,
  pe_ratio numeric,
  ev_to_revenue numeric,
  fcf_margin numeric,
  rule_of_40 numeric,
  valuation_flag text,
  growth_durability_flag text,
  quality_score numeric,
  computed_at timestamptz not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (symbol, snapshot_date)
);
create index if not exists idx_valuation_metrics_symbol on public.valuation_metrics (symbol);
create index if not exists idx_valuation_metrics_computed_at on public.valuation_metrics (computed_at desc);
create index if not exists idx_valuation_metrics_valuation_flag on public.valuation_metrics (valuation_flag);
create index if not exists idx_valuation_metrics_growth_durability on public.valuation_metrics (growth_durability_flag);

create table if not exists public.market_context_snapshots (
  id uuid primary key default gen_random_uuid(),
  captured_at timestamptz not null default now(),
  payload jsonb not null,
  regime text,
  fear_greed int,
  vix numeric,
  created_at timestamptz default now()
);
create index if not exists idx_market_context_captured_at on public.market_context_snapshots (captured_at desc);
create index if not exists idx_market_context_regime on public.market_context_snapshots (regime, captured_at desc);

alter table public.signal_outcomes enable row level security;
drop policy if exists signal_outcomes_read on public.signal_outcomes;
create policy signal_outcomes_read on public.signal_outcomes for select to anon, authenticated using (true);

alter table public.valuation_metrics enable row level security;
drop policy if exists valuation_metrics_read on public.valuation_metrics;
create policy valuation_metrics_read on public.valuation_metrics for select to anon, authenticated using (true);

alter table public.market_context_snapshots enable row level security;
drop policy if exists market_context_snapshots_read on public.market_context_snapshots;
create policy market_context_snapshots_read on public.market_context_snapshots for select to anon, authenticated using (true);

-- Every "last successful scan" read filters by job_name and sorts by started_at, and the only
-- index was the primary key: a full scan of a table that gains ~50 rows a day.
create index if not exists idx_stock_scanner_runs_job_started on public.stock_scanner_runs (job_name, started_at desc);

-- Checked against Yahoo on 2026-12-07. ANSS, CFLT and CYBR were acquired, and QRVO stopped trading.
-- Yahoo now serves a short-Anthropic ETF under ANSS, so the scanner was scoring that fund and showing
-- it as "Ansys". Pure Storage renamed itself Everpure and moved from PSTG to P. History is kept.
do $$
begin
  if to_regclass('public.stock_tickers') is not null then
    update public.stock_tickers set is_active = false, scan_enabled = false
     where symbol in ('ANSS', 'CFLT', 'CYBR', 'QRVO', 'PSTG') and (is_active or scan_enabled);

    insert into public.stock_tickers
      (symbol, provider_symbol, company_name, sector, industry, category, exchange, country, currency, is_active, scan_enabled)
    values ('P', 'P', 'Everpure', 'Technology', 'Data Storage', 'cloud_data', 'NYSE', 'US', 'USD', true, true)
    on conflict (symbol) do nothing;
  end if;
end $$;
