-- restore-drill-rows.sql - put made-up rows into EVERY table of a throwaway database.
--
-- Used only by scripts/restore-drill.sh, and it refuses any database not named for the drill. A restore
-- of empty tables proves little, so a table left empty fails the drill and is named, with the reason.
--
-- Values are worked out from the schema itself: a foreign key takes a row that exists, a listed value is
-- taken from its own check rule, and plain text carries accents, quotes, a backslash, a line break and
-- an emoji, because those are what a bad copy damages. Row 4 of each table leaves out all it may.
--
-- A NEW TABLE WITH A RULE OF ITS OWN (a pattern, a length, two columns that depend on each other) needs a
-- line in `made_up` below: table, column, and a value that passes, where {i} is the row number.
\set ON_ERROR_STOP on
do $$ begin
  if current_database() !~ '^lyra_drill' then
    raise exception 'restore-drill-rows: % is not a drill database, so nothing was written', current_database();
  end if;
end $$;

create temp table made_up (tbl text, col text, val text, primary key (tbl, col));
insert into made_up values
  ('call_records', 'symbol', $v$'TST{i}'$v$),
  ('circle_members', 'paused_by', $v$'blocked'$v$),
  ('community_idea_votes', 'user_id', 'null'),
  ('community_idea_votes', 'voter_key', $v$'voter {i}'$v$),
  ('company_values', 'no_profit_reason', 'null'),
  ('confirmed_changes', 'symbol', $v$'TST{i}'$v$),
  ('feedback_issues', 'url', $v$'https://github.com/made-up/repo/issues/{i}'$v$),
  ('daily_scores', 'score', '5{i}'),
  ('daily_scores', 'close', '1{i}.5'),
  ('filing_summaries', 'lines', $v$'["line one é", "line \"two\""]'$v$),
  ('account_deposits', 'month', $v$date '2026-0{i}-01'$v$),
  ('account_deposits', 'currency', $v$'AUD'$v$),
  ('account_deposits', 'due_on', $v$date '2026-0{i}-05'$v$),
  ('account_deposits', 'asked_on', $v$date '2026-0{i}-06'$v$),
  ('account_deposits', 'answer', $v$'skipped'$v$),
  ('account_goals', 'currency', $v$'AUD'$v$),
  ('account_goals', 'target_date', $v$date '2036-01-01' + {i}$v$),
  ('holding_plans', 'symbol', $v$'TST{i}'$v$),
  ('indicator_connections', 'kind', $v$'link'$v$),
  ('indicator_connections', 'facts', $v$'{"a": "made up {i}"}'$v$),
  ('indicator_days', 'changed_today', $v$'["made up {i}"]'$v$),
  ('indicator_summaries', 'charts', '10'),
  ('insider_buys', 'accession', $v$'0000000000-26-00000{i}'$v$),
  ('insider_buys', 'source_url', $v$'https://www.sec.gov/made-up/{i}'$v$),
  ('market_events', 'kind', $v$'index_move'$v$),
  ('market_events', 'direction', $v$'up'$v$),
  ('market_events', 'move_pct', '1.5'),
  ('market_events', 'threshold_pct', '1'),
  ('market_events', 'strength', '1'),
  ('news_tag_snapshot', 'singleton', 'true'),
  ('news_tag_snapshot', 'articles', $v$'[{"title": "made up é"}]'$v$),
  ('paper_trade_ideas', 'symbol', $v$'TST{i}'$v$),
  ('paper_trade_ideas', 'currency', $v$'USD'$v$),
  ('person_facts', 'expires_at', $v$now() + interval '{i} day'$v$),
  ('sold_lots', 'symbol', $v$'TST{i}'$v$),
  ('sold_lots', 'currency', $v$'AUD'$v$),
  ('sold_lots', 'source', $v$'import'$v$),
  ('read_claims', 'claim_hash', $v$repeat('{i}', 64)$v$),
  ('telegram_chat_proofs', 'chat_id', $v$'99000000{i}'$v$),
  ('user_trade_logs', 'side', $v$'buy'$v$);

-- Accounts first: Lyra's own sign-up trigger gives each its profile, as a real sign-up does.
insert into auth.users (email, raw_user_meta_data)
select 'made-up-' || i || '@example.invalid', jsonb_build_object('full_name', 'Made Up é ' || i) from generate_series(1, 4) i;

do $$
declare
  t record; c record; i int; pass int; value text; names text; vals text; listed text;
  parent record; waiting int; why jsonb := '{}'; empty_tables text := '';
begin
  -- A table can be filled only after the ones it points at, so go round until nothing changes.
  for pass in 1..10 loop
    waiting := 0;
    for t in select k.oid, k.relname from pg_class k where k.relnamespace = 'public'::regnamespace and k.relkind = 'r' order by k.relname loop
      execute format('select count(*) from public.%I', t.relname) into i;
      if i >= 4 or (i > 0 and pass > 1) then continue; end if;
      for i in 1..4 loop
        names := ''; vals := '';
        begin
          for c in
            select a.attname, a.attnum, a.attnotnull, format_type(a.atttypid, null) as kind, a.atthasdef
            from pg_attribute a where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attidentity = '' and a.attgenerated = ''
            order by a.attnum
          loop
            select m.val into value from made_up m where m.tbl = t.relname and m.col = c.attname;
            if value is null and i = 4 and not c.attnotnull then continue; end if;
            if value is null then
              select f.confrelid, pa.attname into parent from pg_constraint f join pg_attribute pa on pa.attrelid = f.confrelid and pa.attnum = f.confkey[1]
              where f.conrelid = t.oid and f.contype = 'f' and f.conkey = array[c.attnum] limit 1;
              if found then
                execute format('select quote_literal(%1$I::text) from %2$s order by %1$I offset (%3$s - 1) %% greatest((select count(*) from %2$s), 1) limit 1', parent.attname, parent.confrelid::regclass, i) into value;
                if value is null and c.attnotnull then raise exception 'waiting for a row in %', parent.confrelid::regclass; end if;
                value := coalesce(value, 'null');
              end if;
            end if;
            if value is null then
              select substring(pg_get_constraintdef(k.oid) from '\m' || c.attname || ' = ANY \((ARRAY\[[^]]*\])') into listed
              from pg_constraint k where k.conrelid = t.oid and k.contype = 'c' and pg_get_constraintdef(k.oid) ~ ('\m' || c.attname || ' = ANY \(ARRAY\[') limit 1;
              if listed is not null then value := format('(%1$s)[1 + (%2$s - 1) %% cardinality(%1$s)]', listed, i); end if;
              listed := null;
            end if;
            if value is null then
              value := case
                when c.kind = 'text' and c.attname in ('symbol', 'ticker') then $v$'TST{i}'$v$
                when c.kind = 'text' then $v$E'{i} é 株 🔺 "q" it''s \\ \n.'$v$
                when c.kind in ('integer', 'bigint', 'smallint') then '{i}'
                when c.kind in ('numeric', 'double precision', 'real') then '{i}.125'
                when c.kind = 'boolean' then '({i} % 2 = 0)'
                when c.kind = 'uuid' then 'gen_random_uuid()'
                when c.kind = 'jsonb' then $v$'{"made up": {i}, "é": ["\"q\"", null, 1.50]}'$v$
                when c.kind = 'date' then $v$date '2026-01-01' + {i}$v$
                when c.kind like 'timestamp%' then $v$timestamptz '2026-01-01 03:04:05.678901+00' + interval '{i} day'$v$
                when c.kind = 'time without time zone' then $v$time '0{i}:30:00.5'$v$
                when c.kind = 'text[]' then $v$array['one {i}', 'two, "q"', '']$v$
                when c.kind = 'integer[]' then 'array[{i}, 2]'
                when c.kind = 'uuid[]' then 'array[gen_random_uuid()]'
              end;
              if value is null then raise exception 'no made-up value for %, a %', c.attname, c.kind; end if;
            end if;
            names := names || ', ' || quote_ident(c.attname);
            vals := vals || ', ' || replace(value, '{i}', i::text);
            value := null;
          end loop;
          -- Written as text and cast by the insert, so a foreign key of any type fits its column.
          execute format('insert into public.%I (%s) values (%s)', t.relname, substr(names, 3), substr(vals, 3));
        exception when others then
          value := null; listed := null;
          why := why || jsonb_build_object(t.relname, sqlerrm);
          waiting := waiting + 1;
        end;
      end loop;
    end loop;
    exit when waiting = 0;
  end loop;

  for t in select k.relname from pg_class k where k.relnamespace = 'public'::regnamespace and k.relkind = 'r' order by k.relname loop
    execute format('select count(*) from public.%I', t.relname) into i;
    if i = 0 then empty_tables := empty_tables || E'\n  ' || t.relname || ': ' || coalesce(why ->> t.relname, 'nothing was tried'); end if;
  end loop;
  if empty_tables <> '' then
    raise exception E'restore-drill-rows: no made-up row fits these tables. Add a line for each to made_up in scripts/restore-drill-rows.sql:%', empty_tables;
  end if;
end $$;

-- One table with some length to it, so more than a handful of rows is copied.
insert into public.stock_candles (symbol, timeframe, candle_time, open, high, low, close, volume)
select (select min(symbol) from public.stock_tickers), '1h', timestamptz '2025-01-01 00:00+00' + n * interval '1 hour', 100 + n % 7, 108, 99, 100.0001 * (1 + n % 7), n
from generate_series(1, 5000) n;
