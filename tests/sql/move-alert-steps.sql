-- Run against the disposable migrations-from-zero database only, from the repository root.
-- Migration 113 widens both old default lists of move steps, records what a four-value name was
-- already past, and leaves a chosen list alone.
begin;

insert into public.stock_tickers (symbol, provider_symbol, company_name)
select s, s, 'Fixture'
from unnest(array['ZZSIX','ZZCHOSEN','ZZNEW','ZZDOWN18','ZZDOWN22','ZZUP22','ZZFLAT','ZZUNSCORED']) as s;

insert into public.watchlist_items (symbol, reference_price, movement_alert_pcts)
values ('ZZSIX', 100, array[-15,-10,-5,5,10,15]), ('ZZCHOSEN', 100, array[-10,-5]);
insert into public.watchlist_items (symbol, reference_price, movement_alert_pcts)
select s, 100, array[-10,-5,5,10]
from unnest(array['ZZDOWN18','ZZDOWN22','ZZUP22','ZZFLAT','ZZUNSCORED']) as s;

-- The older row of each pair says the opposite, so only the latest price can give the answer.
insert into public.watchlist_signal_overlay (watchlist_item_id, symbol, candle_time, current_price)
select w.id, w.symbol, v.candle_time, v.price
from public.watchlist_items w
join (values
  ('ZZDOWN18', '2099-01-01'::timestamptz, 70), ('ZZDOWN18', '2099-01-02', 82),
  ('ZZDOWN22', '2099-01-01', 100), ('ZZDOWN22', '2099-01-02', 78),
  ('ZZUP22', '2099-01-01', 100), ('ZZUP22', '2099-01-02', 122),
  ('ZZFLAT', '2099-01-01', 60), ('ZZFLAT', '2099-01-02', 101),
  ('ZZSIX', '2099-01-02', 78), ('ZZCHOSEN', '2099-01-02', 78)
) as v(symbol, candle_time, price) on v.symbol = w.symbol;

\i supabase/migrations/113_move_alert_steps_add_20.sql

insert into public.watchlist_items (symbol) values ('ZZNEW');

do $$
declare
  eight constant integer[] := array[-20,-15,-10,-5,5,10,15,20];
  wrong text;
begin
  select string_agg(w.symbol, ', ') into wrong
  from public.watchlist_items w
  join (values
    ('ZZSIX', eight, null::integer[]),
    ('ZZCHOSEN', array[-10,-5], null),
    ('ZZNEW', eight, null),
    ('ZZDOWN18', eight, array[-15]),
    ('ZZDOWN22', eight, array[-20,-15]),
    ('ZZUP22', eight, array[15,20]),
    ('ZZFLAT', eight, '{}'),
    ('ZZUNSCORED', eight, '{}')
  ) as expected(symbol, steps, past) on expected.symbol = w.symbol
  where w.movement_alert_pcts is distinct from expected.steps
     or w.move_steps_already_past is distinct from expected.past;
  if wrong is not null then
    raise exception 'migration 113 got these rows wrong: %', wrong;
  end if;
end $$;

rollback;
