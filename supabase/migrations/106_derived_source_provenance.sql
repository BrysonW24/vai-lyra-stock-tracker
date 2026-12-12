-- Derived rows keep the provenance of their input. Historical rows remain NULL.
alter table public.event_risks add column if not exists source_name text;
alter table public.event_risks add column if not exists source_url text;
alter table public.event_risks add column if not exists read_at timestamptz;
alter table public.event_risks add column if not exists source_event_ids text[];

alter table public.valuation_metrics add column if not exists source_name text;
alter table public.valuation_metrics add column if not exists source_url text;
alter table public.valuation_metrics add column if not exists read_at timestamptz;
