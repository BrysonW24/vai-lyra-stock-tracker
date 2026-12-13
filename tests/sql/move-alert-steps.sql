-- Run against the disposable migrations-from-zero database only, from the repository root.
-- Migration 113 widens the old default list of move steps and leaves a chosen list alone.
begin;

insert into public.stock_tickers (symbol, provider_symbol, company_name)
values ('ZZOLD', 'ZZOLD', 'Fixture'), ('ZZCHOSEN', 'ZZCHOSEN', 'Fixture'), ('ZZNEW', 'ZZNEW', 'Fixture');
insert into public.watchlist_items (symbol, movement_alert_pcts)
values ('ZZOLD', array[-15,-10,-5,5,10,15]), ('ZZCHOSEN', array[-10,-5,5,10]);

\i supabase/migrations/113_move_alert_steps_add_20.sql

insert into public.watchlist_items (symbol) values ('ZZNEW');

do $$
declare
  eight constant integer[] := array[-20,-15,-10,-5,5,10,15,20];
begin
  if (select movement_alert_pcts from public.watchlist_items where symbol = 'ZZOLD') is distinct from eight
    or (select movement_alert_pcts from public.watchlist_items where symbol = 'ZZNEW') is distinct from eight
    or (select movement_alert_pcts from public.watchlist_items where symbol = 'ZZCHOSEN') is distinct from array[-10,-5,5,10]
  then
    raise exception 'move alert steps were not widened as migration 113 says';
  end if;
end $$;

rollback;
