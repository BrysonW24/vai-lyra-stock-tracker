-- Run against the disposable migrations-from-zero database only (ci.yml, migrations-from-zero job).
-- Runs scripts/prune-old-rows.sql in its dry-run mode against fixture rows and checks what its views
-- would delete: the stock_signals split (setups 125 days, other statuses 8 days, each symbol's newest 8
-- rows kept) and news_items at 10 days. Nothing is applied; the fixture is removed at the end.
\set ON_ERROR_STOP on

insert into public.stock_tickers (symbol) values ('ZZPA'), ('ZZPB'), ('ZZPC') on conflict do nothing;

-- ZZPA: a measured setup 130 days old (delete), a setup 100 days old (keep), a no_signal 20 days old
-- (delete), a no_signal 5 days old (keep: inside 8 days), and 8 fresh rows (keep: the newest 8).
insert into public.stock_signals (symbol, timeframe, candle_time, strategy_code, signal_type, signal_status, signal_score, created_at) values
  ('ZZPA', '1h', now() - interval '130 days', 'fx', 'fx', 'strong_setup',    80, now() - interval '130 days'),
  ('ZZPA', '1h', now() - interval '100 days', 'fx', 'fx', 'watchlist_setup', 65, now() - interval '100 days'),
  ('ZZPA', '1h', now() - interval '20 days',  'fx', 'fx', 'no_signal',       30, now() - interval '20 days'),
  ('ZZPA', '1h', now() - interval '5 days',   'fx', 'fx', 'weakening',       40, now() - interval '5 days');
insert into public.stock_signals (symbol, timeframe, candle_time, strategy_code, signal_type, signal_status, signal_score, created_at)
select 'ZZPA', '1h', now() - make_interval(hours => h), 'fx', 'fx', 'no_signal', 20, now() - make_interval(hours => h)
from generate_series(1, 8) as g(h);
insert into public.signal_outcomes (symbol, signal_candle_time, signal_type, signal_status, signal_score)
select 'ZZPA', candle_time, 'fx', 'strong_setup', 80 from public.stock_signals
 where symbol = 'ZZPA' and signal_status = 'strong_setup';

-- ZZPB: only two rows, both no_signal and a month old: the newest per symbol, so both stay.
insert into public.stock_signals (symbol, timeframe, candle_time, strategy_code, signal_type, signal_status, signal_score, created_at) values
  ('ZZPB', '1h', now() - interval '30 days', 'fx', 'fx', 'no_signal', 10, now() - interval '30 days'),
  ('ZZPB', '1h', now() - interval '31 days', 'fx', 'fx', 'no_signal', 10, now() - interval '31 days');

-- ZZPC: a setup 130 days old with its entry candle and 7 later candles but no outcome - measurable and
-- unmeasured - behind 8 fresh rows, so the split selects it; the block must catch it.
insert into public.stock_signals (symbol, timeframe, candle_time, strategy_code, signal_type, signal_status, signal_score, created_at) values
  ('ZZPC', '1h', now() - interval '130 days', 'fx', 'fx', 'strong_setup', 85, now() - interval '130 days');
insert into public.stock_signals (symbol, timeframe, candle_time, strategy_code, signal_type, signal_status, signal_score, created_at)
select 'ZZPC', '1h', now() - make_interval(hours => h), 'fx', 'fx', 'no_signal', 20, now() - make_interval(hours => h)
from generate_series(1, 8) as g(h);
insert into public.stock_candles (symbol, timeframe, candle_time, close)
select 'ZZPC', '1h', s.candle_time + make_interval(hours => h), 10
  from public.stock_signals s, generate_series(0, 7) as g(h)
 where s.symbol = 'ZZPC' and s.signal_status = 'strong_setup';

-- News: one story 15 days old (delete, and its tag with it by cascade), one 2 days old (keep).
insert into public.news_items (title, headline, source, published_at) values
  ('zzp old', 'zzp old', 'ZZP', now() - interval '15 days'),
  ('zzp new', 'zzp new', 'ZZP', now() - interval '2 days');

\set apply 0
\ir ../../scripts/prune-old-rows.sql

do $$
declare
  picked text[];
begin
  select array_agg(s.symbol || ':' || s.signal_status order by s.symbol, s.signal_status)
    into picked
    from public.stock_signals s join prune_stock_signals p on p.id = s.id
   where s.symbol like 'ZZP%';
  if picked is distinct from array['ZZPA:no_signal', 'ZZPA:strong_setup', 'ZZPC:strong_setup'] then
    raise exception 'split rule selected %', picked;
  end if;
  if exists (select 1 from public.stock_signals s join prune_stock_signals p on p.id = s.id where s.symbol = 'ZZPB') then
    raise exception 'a symbol''s newest rows were selected';
  end if;
  -- thinning (only rows with reasons or readings count): none yet; then every old row outside the newest 8.
  if exists (select 1 from thin_stock_signals) then
    raise exception 'rows with nothing to empty were selected';
  end if;
  update public.stock_signals set explanation = '{}' where symbol like 'ZZP%';
  select array_agg(s.symbol || ':' || s.signal_status order by s.symbol, s.signal_status)
    into picked
    from public.stock_signals s join thin_stock_signals t on t.id = s.id
   where s.symbol like 'ZZP%';
  if picked is distinct from array['ZZPA:no_signal', 'ZZPA:strong_setup', 'ZZPA:watchlist_setup', 'ZZPC:strong_setup'] then
    raise exception 'thinning selected %', picked;
  end if;
  if not exists (select 1 from public.stock_signals s join unmeasured_setups u on u.id = s.id where s.symbol = 'ZZPC') then
    raise exception 'the unmeasured setup was not caught by the block';
  end if;
  if (select array_agg(n.headline order by n.headline) from public.news_items n join prune_news_items p on p.id = n.id where n.source = 'ZZP')
     is distinct from array['zzp old'] then
    raise exception 'news rule selected the wrong stories';
  end if;
end $$;

\if :blocked
  \echo 'blocked as expected: an unmeasured setup refuses every delete'
\else
  do $$ begin raise exception 'expected the unmeasured-setup block to be set'; end $$;
\endif

-- The apply path, because an emptied column cannot be got back: every fixture row gets both texts, the script
-- runs with only apply_thin on, and nothing but those two columns of the selected rows may change.
update public.stock_signals set explanation = '{"why": "fx"}', raw_payload = '{"rsi": 41}' where symbol like 'ZZP%';
create temp table thin_before as
  select id, symbol, signal_status, signal_score, candle_time from public.stock_signals where symbol like 'ZZP%';
create temp table thin_picked as
  select t.id from thin_stock_signals t join thin_before b on b.id = t.id;
create temp table thin_kept as
  select id from thin_before where id not in (select id from thin_picked);
-- The script makes its views afresh; the three tables above must outlive that, so only the views go.
drop view thin_stock_signals, unmeasurable_setups, unmeasured_setups, prune_stock_candles, prune_stock_alerts,
  prune_stock_signals, prune_news_items, prune_stock_indicators, prune_market_context_snapshots,
  prune_market_events, prune_stock_signal_scores, prune_ticker_news_map;
\set apply_thin 1
\ir ../../scripts/prune-old-rows.sql

do $$
begin
  if (select count(*) from thin_picked) <> 4 then
    raise exception 'expected 4 rows to thin, picked %', (select count(*) from thin_picked);
  end if;
  if exists (select 1 from public.stock_signals s join thin_picked p on p.id = s.id
              where s.explanation is not null or s.raw_payload is not null) then
    raise exception 'a selected row kept its text';
  end if;
  if exists (select 1 from public.stock_signals s join thin_kept k on k.id = s.id
              where s.explanation is null or s.raw_payload is null) then
    raise exception 'an unselected row lost its text';
  end if;
  if (select count(*) from public.stock_signals s join thin_before b on b.id = s.id
       where s.signal_status = b.signal_status and s.signal_score = b.signal_score and s.candle_time = b.candle_time)
     <> (select count(*) from thin_before) then
    raise exception 'a row was deleted, or its score, status or candle time changed';
  end if;
  if exists (select 1 from thin_stock_signals) then
    raise exception 'a second run would still select rows';
  end if;
end $$;

delete from public.news_items where source = 'ZZP';
delete from public.signal_outcomes where symbol like 'ZZP%';
delete from public.stock_candles where symbol like 'ZZP%';
delete from public.stock_signals where symbol like 'ZZP%';
delete from public.stock_tickers where symbol in ('ZZPA', 'ZZPB', 'ZZPC');
\echo 'prune-signals-news: ok'
