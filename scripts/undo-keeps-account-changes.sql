-- undo-keeps-account-changes.sql - run by migrate-from-zero.sh after the migrations (115).
-- Undo on an account puts a lot's figures back exactly only while they are still as the buy left it (notes
-- do not count, and the reader's notes stay). A lot the reader changed since keeps their changes and loses
-- only the trade's shares; a lot opened by a first buy never loses shares added later; a lot removed since
-- is not brought back; a lot replaced by an import loses the shares from the one that replaced it; undos
-- in a row keep matching, and an edit between two undos is kept. A buy into a lot the reader holds leaves
-- their notes alone. An undo whose own lot is still active leaves the symbol's other lots alone. An undo
-- that cannot be done cleanly (fewer shares left than the buy bought, a lot with no share count, the
-- trade's lot gone with two or more active lots left, or a row from before 115) is refused with nothing
-- changed, cash included. The cash comes back with every undo that goes ahead. Runs as `authenticated`
-- with a JWT sub.

set client_min_messages = warning;

delete from public.user_trade_logs where user_id = '55555555-5555-5555-5555-555555555555';
delete from public.portfolio_positions where user_id = '55555555-5555-5555-5555-555555555555';

insert into auth.users (id, email) values ('55555555-5555-5555-5555-555555555555', 'undo-keeps@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('55555555-5555-5555-5555-555555555555', 'undo-keeps@example.test', 'Undo Keeps') on conflict (id) do nothing;
-- The account names its currency: since 116 there is no USD default (currency-not-guessed.sql covers none saved).
update public.profiles set base_currency = 'USD' where id = '55555555-5555-5555-5555-555555555555';
insert into public.operator_profiles (user_id) values ('55555555-5555-5555-5555-555555555555') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 10000 where user_id = '55555555-5555-5555-5555-555555555555';
insert into public.stock_tickers (symbol, company_name) values
  ('UKEDIT', 'Undo keeps an edit'), ('UKFIRST', 'Undo keeps shares added later'), ('UKGONE', 'Undo keeps a removal'),
  ('UKCHAIN', 'Undos in a row'), ('UKBETWEEN', 'An edit between two undos'), ('UKNOTES', 'Notes alone changed'),
  ('UKFEW', 'Fewer shares left'), ('UKZERO', 'No shares left'), ('UKREPL', 'Replaced by an import'),
  ('UKOLD', 'A row from before 115'), ('UKKEEP', 'A buy keeps the reader''s note'), ('UKTWO', 'Two lots, own lot active'),
  ('UKMULTI', 'Two lots, own lot gone'), ('UKNULL', 'A lot with no share count')
  on conflict (symbol) do nothing;

-- Supabase grants table DML to `authenticated`; vanilla Postgres does not (see rls-tenant-fence.sql).
grant select, insert, update on public.portfolio_positions, public.user_trade_logs, public.operator_profiles to authenticated;
grant select on public.profiles, public.stock_tickers to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);

-- Every step is its own statement (its own transaction), as separate requests are: the undo order guard
-- compares created_at, the moment each trade was saved (153).
create temp table uk_ids (tag text primary key, id uuid);
grant all on uk_ids to authenticated;

create or replace function pg_temp.lot(p_symbol text) returns public.portfolio_positions
language sql as $$
  select * from public.portfolio_positions where user_id = auth.uid() and symbol = p_symbol order by created_at desc limit 1
$$;
create or replace function pg_temp.undo(p_tag text) returns text
language sql as $$
  select public.undo_trade_log((select id from uk_ids where tag = p_tag))->>'note'
$$;
create or replace function pg_temp.cash() returns numeric
language sql as $$
  select cash_available from public.operator_profiles where user_id = auth.uid()
$$;

-- 1. An edit after a buy into a held lot is kept: only the trade's shares come off.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKEDIT', 500, 5, 100, 'chat', null, 'USD', 2, date '2026-12-01');
  insert into uk_ids values ('edit0', (r->>'id')::uuid);
end $$;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKEDIT', 130, 1, 130, 'chat', null, 'USD', 1, null);
  insert into uk_ids values ('edit', (r->>'id')::uuid);
end $$;
do $$ begin
  update public.portfolio_positions set average_buy_price = 111, brokerage_fee = 20, notes = 'mine'
    where user_id = auth.uid() and symbol = 'UKEDIT' and is_active;
end $$;
do $$ declare note text; pos public.portfolio_positions; begin
  note := pg_temp.undo('edit');
  pos := pg_temp.lot('UKEDIT');
  if note is distinct from 'You changed UKEDIT after this trade, so Lyra only took the trade''s shares off. Check its average cost.' then
    raise exception 'edited lot: wrong note %', note;
  end if;
  if pos.quantity <> 5 or pos.average_buy_price <> 111 or pos.brokerage_fee <> 20 or pos.notes <> 'mine' or not pos.is_active then
    raise exception 'edited lot was overwritten: qty %, avg %, fee %, notes %', pos.quantity, pos.average_buy_price, pos.brokerage_fee, pos.notes;
  end if;
end $$;
do $$ begin perform pg_temp.undo('edit0'); end $$;

-- 2. A first buy never takes shares added later: imported over with 12, undo leaves 7 at the reader's cost.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKFIRST', 500, 5, 100, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('first', (r->>'id')::uuid);
end $$;
do $$ begin
  update public.portfolio_positions set quantity = 12, average_buy_price = 140
    where user_id = auth.uid() and symbol = 'UKFIRST' and is_active;
end $$;
do $$ declare note text; pos public.portfolio_positions; begin
  note := pg_temp.undo('first');
  pos := pg_temp.lot('UKFIRST');
  if note not like 'You changed UKFIRST after this trade%' then raise exception 'first buy: wrong note %', note; end if;
  if not pos.is_active or pos.quantity <> 7 or pos.average_buy_price <> 140 then
    raise exception 'first buy undo took shares added later: active %, qty %, avg %', pos.is_active, pos.quantity, pos.average_buy_price;
  end if;
end $$;

-- 3. A lot removed since is not brought back.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKGONE', 500, 5, 100, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('gone', (r->>'id')::uuid);
end $$;
do $$ begin
  update public.portfolio_positions set is_active = false where user_id = auth.uid() and symbol = 'UKGONE';
end $$;
do $$ declare note text; begin
  note := pg_temp.undo('gone');
  if note is distinct from 'You removed UKGONE after this trade, so Lyra did not bring it back. The cash it took is back in your available cash.' then
    raise exception 'removed lot: wrong note %', note;
  end if;
  if (pg_temp.lot('UKGONE')).is_active then raise exception 'a removed lot was brought back'; end if;
end $$;

-- 4. Three buys undone in a row: each finds the lot as its buy left it, and the lot goes back exactly,
-- notes included: each buy wrote its own line into them, and each undo puts back the line before it.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKCHAIN', 500, 5, 100, 'chat', null, 'USD', 3, date '2026-12-01');
  insert into uk_ids values ('c1', (r->>'id')::uuid);
end $$;
do $$ begin update public.portfolio_positions set notes = 'core' where user_id = auth.uid() and symbol = 'UKCHAIN' and is_active; end $$;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKCHAIN', 260, 2, 130, 'chat', null, 'USD', 1, date '2026-11-20');
  insert into uk_ids values ('c2', (r->>'id')::uuid);
end $$;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKCHAIN', 150, 1, 150, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('c3', (r->>'id')::uuid);
end $$;
do $$ declare note text; pos public.portfolio_positions; begin
  note := pg_temp.undo('c3');
  pos := pg_temp.lot('UKCHAIN');
  if note is not null or pos.quantity <> 7 or pos.brokerage_fee <> 4 or pos.purchase_date <> date '2026-11-20' then
    raise exception 'third undo: note %, qty %, fee %, date %', note, pos.quantity, pos.brokerage_fee, pos.purchase_date;
  end if;
end $$;
do $$ declare note text; pos public.portfolio_positions; begin
  note := pg_temp.undo('c2');
  pos := pg_temp.lot('UKCHAIN');
  if note is not null or pos.quantity <> 5 or pos.average_buy_price <> 100 or pos.brokerage_fee <> 3
     or pos.purchase_date <> date '2026-12-01' or pos.notes <> 'core' then
    raise exception 'second undo did not restore exactly: note %, qty %, avg %, fee %, date %, notes %',
      note, pos.quantity, pos.average_buy_price, pos.brokerage_fee, pos.purchase_date, pos.notes;
  end if;
end $$;
-- The reader's note 'core' was set after the first buy: notes do not count, so the first undo still
-- finds the lot as its buy left it and closes the lot it opened.
do $$ declare note text; begin
  note := pg_temp.undo('c1');
  if note is not null then raise exception 'first undo: a notes-only change gave a note %', note; end if;
  if (pg_temp.lot('UKCHAIN')).is_active then raise exception 'the first buy''s lot was not closed'; end if;
end $$;

-- 5. An edit between two undos is kept.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKBETWEEN', 500, 5, 100, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('b1', (r->>'id')::uuid);
end $$;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKBETWEEN', 110, 1, 110, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('b2', (r->>'id')::uuid);
end $$;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKBETWEEN', 240, 2, 120, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('b3', (r->>'id')::uuid);
end $$;
do $$ begin if pg_temp.undo('b3') is not null then raise exception 'an unchanged lot gave a note'; end if; end $$;
do $$ begin update public.portfolio_positions set brokerage_fee = 9, notes = 'between' where user_id = auth.uid() and symbol = 'UKBETWEEN' and is_active; end $$;
do $$ declare note text; pos public.portfolio_positions; begin
  note := pg_temp.undo('b2');
  pos := pg_temp.lot('UKBETWEEN');
  if note not like 'You changed UKBETWEEN after this trade%' or pos.quantity <> 5 or pos.brokerage_fee <> 9 or pos.notes <> 'between' then
    raise exception 'edit between undos: note %, qty %, fee %, notes %', note, pos.quantity, pos.brokerage_fee, pos.notes;
  end if;
end $$;
do $$ begin perform pg_temp.undo('b1'); end $$;

-- 6. Notes alone changed: the figures go back exactly, and the reader's notes stay.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKNOTES', 500, 5, 100, 'chat', null, 'USD', 2, date '2026-12-01');
  insert into uk_ids values ('n0', (r->>'id')::uuid);
end $$;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKNOTES', 130, 1, 130, 'chat', null, 'USD', 1, date '2026-11-15');
  insert into uk_ids values ('n1', (r->>'id')::uuid);
end $$;
do $$ begin update public.portfolio_positions set notes = 'mine' where user_id = auth.uid() and symbol = 'UKNOTES' and is_active; end $$;
do $$ declare note text; pos public.portfolio_positions; begin
  note := pg_temp.undo('n1');
  pos := pg_temp.lot('UKNOTES');
  if note is not null or pos.quantity <> 5 or pos.average_buy_price <> 100 or pos.brokerage_fee <> 2
     or pos.purchase_date <> date '2026-12-01' or pos.notes <> 'mine' then
    raise exception 'notes-only change: note %, qty %, avg %, fee %, date %, notes %',
      note, pos.quantity, pos.average_buy_price, pos.brokerage_fee, pos.purchase_date, pos.notes;
  end if;
end $$;
do $$ begin perform pg_temp.undo('n0'); end $$;

-- 7. Fewer shares left than the buy bought: refused, and the lot, the cash and the log are unchanged.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKFEW', 500, 5, 100, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('few', (r->>'id')::uuid);
end $$;
do $$ begin update public.portfolio_positions set quantity = 3 where user_id = auth.uid() and symbol = 'UKFEW' and is_active; end $$;
do $$ declare msg text; cash_before numeric := pg_temp.cash(); pos public.portfolio_positions; begin
  begin
    perform pg_temp.undo('few');
  exception when others then msg := sqlerrm;
  end;
  if msg is distinct from 'You now hold fewer UKFEW shares than this trade bought, so Lyra can''t undo it. Nothing was changed.' then
    raise exception 'fewer shares: wrong refusal %', msg;
  end if;
  pos := pg_temp.lot('UKFEW');
  if not pos.is_active or pos.quantity <> 3 then raise exception 'a refused undo changed the lot: active %, qty %', pos.is_active, pos.quantity; end if;
  if pg_temp.cash() <> cash_before then raise exception 'a refused undo moved the cash: % then %', cash_before, pg_temp.cash(); end if;
  if (select status from public.user_trade_logs where id = (select id from uk_ids where tag = 'few')) <> 'applied' then
    raise exception 'a refused undo marked the trade undone';
  end if;
end $$;
-- Put the shares back as the buy left them, and the undo goes ahead.
do $$ begin update public.portfolio_positions set quantity = 5 where user_id = auth.uid() and symbol = 'UKFEW' and is_active; end $$;
do $$ begin if pg_temp.undo('few') is not null then raise exception 'an unchanged lot gave a note'; end if; end $$;

-- 8. Exactly the trade's shares left: the lot is closed, and the note says so.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKZERO', 200, 2, 100, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('z0', (r->>'id')::uuid);
end $$;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKZERO', 330, 3, 110, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('z1', (r->>'id')::uuid);
end $$;
do $$ begin update public.portfolio_positions set quantity = 3, average_buy_price = 90 where user_id = auth.uid() and symbol = 'UKZERO' and is_active; end $$;
do $$ declare note text; begin
  note := pg_temp.undo('z1');
  if note is distinct from 'You changed UKZERO after this trade, so Lyra only took the trade''s shares off. Check its average cost. That left no UKZERO shares, so Lyra removed UKZERO.' then
    raise exception 'zero left: wrong note %', note;
  end if;
  if (pg_temp.lot('UKZERO')).is_active then raise exception 'a lot with no shares left is still active'; end if;
end $$;
do $$ declare note text; begin
  note := pg_temp.undo('z0');
  if note not like 'You removed UKZERO after this trade%' then raise exception 'after zero: wrong note %', note; end if;
end $$;

-- 9. Replaced by an import: the trade's lot is closed and a new one holds the symbol. The shares come off
-- the lot that replaced it, its figures stay, and the note says it was replaced, not removed.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKREPL', 500, 5, 100, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('repl', (r->>'id')::uuid);
end $$;
do $$ begin
  update public.portfolio_positions set is_active = false where user_id = auth.uid() and symbol = 'UKREPL';
  insert into public.portfolio_positions (user_id, symbol, quantity, average_buy_price, brokerage_fee, purchase_date, notes, is_active)
    values (auth.uid(), 'UKREPL', 9, 120, 4, date '2026-10-01', 'imported', true);
end $$;
do $$ declare note text; pos public.portfolio_positions; begin
  note := pg_temp.undo('repl');
  if note is distinct from 'UKREPL was replaced after this trade, so Lyra only took the trade''s shares off the holding that replaced it. Check its average cost.' then
    raise exception 'replaced lot: wrong note %', note;
  end if;
  select * into pos from public.portfolio_positions where user_id = auth.uid() and symbol = 'UKREPL' and is_active;
  if pos.quantity <> 4 or pos.average_buy_price <> 120 or pos.brokerage_fee <> 4 or pos.purchase_date <> date '2026-10-01' or pos.notes <> 'imported' then
    raise exception 'replacing lot: qty %, avg %, fee %, date %, notes %', pos.quantity, pos.average_buy_price, pos.brokerage_fee, pos.purchase_date, pos.notes;
  end if;
  if (select count(*) from public.portfolio_positions where user_id = auth.uid() and symbol = 'UKREPL' and is_active) <> 1 then
    raise exception 'the replaced lot was brought back';
  end if;
end $$;

-- 10. A row from before 115 has no after copy: nothing is derived, the undo is refused, nothing changes.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKOLD', 500, 5, 100, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('old', (r->>'id')::uuid);
end $$;
do $$ begin
  update public.user_trade_logs
    set after_quantity = null, after_average_buy_price = null, after_brokerage_fee = null, after_purchase_date = null
    where id = (select id from uk_ids where tag = 'old');
end $$;
do $$ declare msg text; cash_before numeric := pg_temp.cash(); begin
  begin
    perform pg_temp.undo('old');
  exception when others then msg := sqlerrm;
  end;
  if msg is distinct from 'This trade was logged before Lyra kept a copy of the holding, so Lyra can''t undo it here. Nothing was changed.' then
    raise exception 'old row: wrong refusal %', msg;
  end if;
  if not (pg_temp.lot('UKOLD')).is_active or (pg_temp.lot('UKOLD')).quantity <> 5 or pg_temp.cash() <> cash_before then
    raise exception 'a refused old-row undo changed the lot or the cash';
  end if;
end $$;
-- Close it out so the cash check below covers every other case: the buy's cash is still out.
do $$ begin
  update public.operator_profiles set cash_available = cash_available + 500 where user_id = auth.uid();
end $$;

-- 11. A buy into a lot the reader holds leaves their note alone, before any undo.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKKEEP', 500, 5, 100, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('k0', (r->>'id')::uuid);
end $$;
do $$ begin update public.portfolio_positions set notes = 'my reason' where user_id = auth.uid() and symbol = 'UKKEEP' and is_active; end $$;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKKEEP', 110, 1, 110, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('k1', (r->>'id')::uuid);
end $$;
do $$ begin
  if (pg_temp.lot('UKKEEP')).notes is distinct from 'my reason' then
    raise exception 'a buy into a held lot replaced the reader''s note with %', (pg_temp.lot('UKKEEP')).notes;
  end if;
end $$;
do $$ begin
  if pg_temp.undo('k1') is not null then raise exception 'an unchanged lot gave a note'; end if;
  if (pg_temp.lot('UKKEEP')).notes is distinct from 'my reason' or (pg_temp.lot('UKKEEP')).quantity <> 5 then
    raise exception 'undo lost the note or the figures: notes %, qty %', (pg_temp.lot('UKKEEP')).notes, (pg_temp.lot('UKKEEP')).quantity;
  end if;
end $$;
do $$ begin perform pg_temp.undo('k0'); end $$;

-- 12. Two active lots, the trade's own still active: undo uses it and leaves the other alone.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKTWO', 500, 5, 100, 'chat', null, 'USD', 0, date '2026-12-01');
  insert into uk_ids values ('t0', (r->>'id')::uuid);
end $$;
do $$ begin
  insert into public.portfolio_positions (user_id, symbol, quantity, average_buy_price, brokerage_fee, purchase_date, notes, is_active)
    values (auth.uid(), 'UKTWO', 3, 120, 1, date '2026-09-01', 'other lot', true);
end $$;
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKTWO', 110, 1, 110, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('t1', (r->>'id')::uuid);
end $$;
do $$ declare note text; own public.portfolio_positions; other public.portfolio_positions; begin
  note := pg_temp.undo('t1');
  select * into own from public.portfolio_positions where id = (select portfolio_position_id from public.user_trade_logs where id = (select id from uk_ids where tag = 't1'));
  select * into other from public.portfolio_positions where user_id = auth.uid() and symbol = 'UKTWO' and notes = 'other lot';
  if note is not null or own.quantity <> 5 or own.average_buy_price <> 100 then
    raise exception 'own lot: note %, qty %, avg %', note, own.quantity, own.average_buy_price;
  end if;
  if other.quantity <> 3 or other.average_buy_price <> 120 or other.brokerage_fee <> 1 or not other.is_active then
    raise exception 'the other lot was touched: qty %, avg %, fee %, active %', other.quantity, other.average_buy_price, other.brokerage_fee, other.is_active;
  end if;
end $$;
do $$ declare other public.portfolio_positions; begin
  perform pg_temp.undo('t0');
  select * into other from public.portfolio_positions where user_id = auth.uid() and symbol = 'UKTWO' and notes = 'other lot';
  if other.quantity <> 3 or not other.is_active then raise exception 'the other lot was touched by the first buy''s undo'; end if;
end $$;

-- 13. The trade's lot gone and two active lots left: Lyra cannot tell which, so it refuses and changes nothing.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKMULTI', 500, 5, 100, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('multi', (r->>'id')::uuid);
end $$;
do $$ begin
  update public.portfolio_positions set is_active = false where user_id = auth.uid() and symbol = 'UKMULTI';
  insert into public.portfolio_positions (user_id, symbol, quantity, average_buy_price, brokerage_fee, purchase_date, notes, is_active)
    values (auth.uid(), 'UKMULTI', 9, 120, 0, date '2026-10-01', 'lot b', true),
           (auth.uid(), 'UKMULTI', 4, 130, 0, date '2026-10-02', 'lot c', true);
end $$;
do $$ declare msg text; cash_before numeric := pg_temp.cash(); begin
  begin
    perform pg_temp.undo('multi');
  exception when others then msg := sqlerrm;
  end;
  if msg is distinct from 'You hold UKMULTI in more than one lot, so Lyra can''t tell which to take the shares off. Nothing was changed.' then
    raise exception 'two lots: wrong refusal %', msg;
  end if;
  if (select sum(quantity) from public.portfolio_positions where user_id = auth.uid() and symbol = 'UKMULTI' and is_active) <> 13
     or pg_temp.cash() <> cash_before
     or (select status from public.user_trade_logs where id = (select id from uk_ids where tag = 'multi')) <> 'applied' then
    raise exception 'a refused two-lot undo changed something';
  end if;
end $$;
-- With one lot left, the undo goes ahead on it.
do $$ begin update public.portfolio_positions set is_active = false where user_id = auth.uid() and symbol = 'UKMULTI' and notes = 'lot c'; end $$;
do $$ begin
  if pg_temp.undo('multi') not like 'UKMULTI was replaced after this trade%' then raise exception 'one lot left: wrong note'; end if;
  if (select quantity from public.portfolio_positions where user_id = auth.uid() and symbol = 'UKMULTI' and notes = 'lot b') <> 4 then
    raise exception 'one lot left: the shares did not come off lot b';
  end if;
end $$;

-- 14. A lot with no share count: refused, nothing changed.
do $$ declare r jsonb; begin
  r := public.log_buy_trade('UKNULL', 500, 5, 100, 'chat', null, 'USD', 0, null);
  insert into uk_ids values ('null', (r->>'id')::uuid);
end $$;
do $$ begin update public.portfolio_positions set quantity = null where user_id = auth.uid() and symbol = 'UKNULL' and is_active; end $$;
do $$ declare msg text; cash_before numeric := pg_temp.cash(); begin
  begin
    perform pg_temp.undo('null');
  exception when others then msg := sqlerrm;
  end;
  if msg is distinct from 'Your UKNULL holding has no share count, so Lyra can''t undo this trade. Nothing was changed.' then
    raise exception 'no share count: wrong refusal %', msg;
  end if;
  if (pg_temp.lot('UKNULL')).quantity is not null or not (pg_temp.lot('UKNULL')).is_active or pg_temp.cash() <> cash_before then
    raise exception 'a refused no-share-count undo changed something';
  end if;
end $$;
do $$ begin update public.portfolio_positions set quantity = 5 where user_id = auth.uid() and symbol = 'UKNULL' and is_active; end $$;
do $$ begin perform pg_temp.undo('null'); end $$;

-- The cash came back with every undo that went ahead, whatever happened to the lots.
do $$ begin
  if pg_temp.cash() <> 10000 then raise exception 'cash after every undo is %, expected 10000', pg_temp.cash(); end if;
end $$;

reset role;
delete from public.user_trade_logs where user_id = '55555555-5555-5555-5555-555555555555';
delete from public.portfolio_positions where user_id = '55555555-5555-5555-5555-555555555555';
