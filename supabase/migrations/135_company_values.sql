-- 135_company_values.sql
-- Each scanned US company's last year of profit and its share counts, from its own SEC filings, one row a company
-- (workers/company_value, the last step of Nightly Maintenance). The app multiplies them by today's price: what a share
-- costs for each $1 of profit, and what the company is worth.
--
-- Why a table: each comes from a file of several megabytes that is never read at page load. Not company_facts (129):
-- there a new look replaces the row and its read date, and an empty value means "nothing certain", so a failed read
-- could not keep the last good figure under its own date.
--
-- A failed read moves tried_at and nothing else. A good read replaces every figure, including with none when the filings
-- no longer support one, and no_profit_reason or no_value_reason then says why. Every figure carries its period, and read_at.
--
-- Small on purpose: 99 rows of about 500 bytes, replaced in place, so it grows only with the scan list. Public filings,
-- so anyone may read; only the service role writes. Until this is applied the job prints a notice and stops, and the app
-- says "Not read yet". Idempotent + additive.
create table if not exists public.company_values (
  symbol            text primary key check (char_length(symbol) between 1 and 12),
  tried_at          timestamptz not null,
  -- Null until SEC has answered once.
  read_at           timestamptz,
  -- US dollars, on the day it was read. Far from today's price, a share split may have come between.
  price_at_read     numeric check (price_at_read > 0),
  -- US dollars over the last four quarters. Zero or less is a year with no profit.
  profit_usd        numeric,
  profit_from       date,
  profit_to         date,
  no_profit_reason  text check (no_profit_reason in (
    'foreign_accounts', 'not_with_sec', 'unclear_company', 'restated', 'does_not_add_up', 'quarter_missing', 'old_report', 'share_classes'
  )),
  -- The average over the newest quarter (or year), shares promised to staff and lenders included, in today's shares.
  diluted_shares    numeric check (diluted_shares > 0),
  diluted_to        date,
  -- The count on the newest report's cover page, in today's shares.
  cover_shares      numeric check (cover_shares > 0),
  cover_on          date,
  -- Null when the company can be valued on the cover count: it is within 5% of the average.
  no_value_reason   text check (no_value_reason in (
    'foreign_accounts', 'not_with_sec', 'unclear_company', 'old_report', 'share_classes', 'shares_not_known', 'share_counts_differ'
  )),
  constraint company_values_dated check (
    (profit_usd is null or (profit_from is not null and profit_to is not null))
    and (diluted_shares is null or diluted_to is not null)
    and (cover_shares is null or cover_on is not null)
  ),
  constraint company_values_read check (
    case when read_at is null then coalesce(profit_usd, diluted_shares, cover_shares) is null and coalesce(no_profit_reason, no_value_reason) is null
    else price_at_read is not null and (profit_usd is null) = (no_profit_reason is not null)
      and (no_value_reason is not null or (cover_shares is not null and diluted_shares is not null)) end
  )
);

alter table public.company_values enable row level security;
revoke all on public.company_values from public, anon, authenticated;
grant select on public.company_values to anon, authenticated;
drop policy if exists company_values_read_all on public.company_values;
create policy company_values_read_all on public.company_values for select to anon, authenticated using (true);
-- No write policies and no write grants: the service role only.
