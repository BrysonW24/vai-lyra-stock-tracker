-- 100_ipos_offer_range.sql
-- Board row 390. Finnhub sends an IPO price as a range ("14.00-16.00"); the worker kept only the low end in
-- offer_price, so the page showed $14.00 as if it were the price. offer_price_high holds the top of the range
-- when there is one; NULL means the offer is a single price. Additive and safe to re-run.
alter table public.ipos add column if not exists offer_price_high numeric;
