-- 114_ipos_provider_status.sql
-- The provider's own status for a listing, as sent (Finnhub: expected, priced, withdrawn, filed), plus
-- 'missing' when a complete read no longer names a listing that was upcoming. ipos.status stays what Lyra
-- shows: upcoming, priced, recent, plus 'unconfirmed' (a past listing the provider never called priced)
-- and 'withdrawn'. No check constraint exists on either column, so none is added or changed.
-- Apply BEFORE the worker and app that read provider_status are deployed.
alter table public.ipos add column if not exists provider_status text;
