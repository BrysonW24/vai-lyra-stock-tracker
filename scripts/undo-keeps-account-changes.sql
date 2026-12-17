-- undo-keeps-account-changes.sql - run by migrate-from-zero.sh after the migrations (115).
-- Undo on an account puts a lot back exactly only while it is still as the buy left it. A lot the reader
-- changed since keeps their changes and loses only the trade's shares; a lot opened by a first buy never
-- loses shares added later; a lot removed since is not brought back; undos in a row keep matching, and an
-- edit between two undos is kept. The cash comes back every time. Runs as `authenticated` with a JWT sub.

set client_min_messages = warning;

delete from public.user_trade_logs where user_id = '55555555-5555-5555-5555-555555555555';
delete from public.portfolio_positions where user_id = '55555555-5555-5555-5555-555555555555';

insert into auth.users (id, email) values ('55555555-5555-5555-5555-555555555555', 'undo-keeps@example.test') on conflict (id) do nothing;
insert into public.profiles (id, email, display_name) values ('55555555-5555-5555-5555-555555555555', 'undo-keeps@example.test', 'Undo Keeps') on conflict (id) do nothing;
insert into public.operator_profiles (user_id) values ('55555555-5555-5555-5555-555555555555') on conflict (user_id) do nothing;
update public.operator_profiles set cash_available = 10000 where user_id = '55555555-5555-5555-5555-555555555555';
insert into public.stock_tickers (symbol, company_name) values
  ('UKEDIT', 'Undo keeps an edit'), ('UKFIRST', 'Undo keeps shares added later'), ('UKGONE', 'Undo keeps a removal'),
  ('UKCHAIN', 'Undos in a row'), ('UKBETWEEN', 'An edit between two undos')
  on conflict (symbol) do nothing;

-- Supabase grants table DML to `authenticated`; vanilla Postgres does not (see rls-tenant-fence.sql).
grant select, insert, update on public.portfolio_positions, public.user_trade_logs, public.operator_profiles to authenticated;
grant select on public.profiles, public.stock_tickers to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);

-- Every step is its own statement (its own transaction), as separate requests are: the undo order guard
-- compares created_at, which is the transaction time.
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
  if note is distinct from 'You removed UKGONE after this trade, so Lyra did not bring it back.' then raise exception 'removed lot: wrong note %', note; end if;
  if (pg_temp.lot('UKGONE')).is_active then raise exception 'a removed lot was brought back'; end if;
end $$;

-- 4. Three buys undone in a row: each finds the lot as its buy left it, and the lot goes back exactly.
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
-- The reader's note 'core' was set after the first buy, so the first undo finds a changed lot.
do $$ declare note text; begin
  note := pg_temp.undo('c1');
  if note not like 'You changed UKCHAIN after this trade%' then raise exception 'first undo: wrong note %', note; end if;
  if (pg_temp.lot('UKCHAIN')).is_active then raise exception 'the first buy''s shares were not taken off'; end if;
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
do $$ begin update public.portfolio_positions set notes = 'between' where user_id = auth.uid() and symbol = 'UKBETWEEN' and is_active; end $$;
do $$ declare note text; pos public.portfolio_positions; begin
  note := pg_temp.undo('b2');
  pos := pg_temp.lot('UKBETWEEN');
  if note not like 'You changed UKBETWEEN after this trade%' or pos.quantity <> 5 or pos.notes <> 'between' then
    raise exception 'edit between undos: note %, qty %, notes %', note, pos.quantity, pos.notes;
  end if;
end $$;
do $$ begin perform pg_temp.undo('b1'); end $$;

-- The cash came back every time, whatever happened to the lots.
do $$ begin
  if pg_temp.cash() <> 10000 then raise exception 'cash after every undo is %, expected 10000', pg_temp.cash(); end if;
end $$;

reset role;
delete from public.user_trade_logs where user_id = '55555555-5555-5555-5555-555555555555';
delete from public.portfolio_positions where user_id = '55555555-5555-5555-5555-555555555555';
