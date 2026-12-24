-- sold-lots.sql - run by migrate-from-zero.sh after the migrations (sold_lots). As a signed-in reader: a sale
-- saved twice counts once, two equal sales can both be kept, nothing saved is changed but undone_at, and one
-- account sees nothing of another's.

set client_min_messages = warning;

begin;

insert into auth.users (id, email) values
  ('71700000-0000-4000-8000-000000000001', 'sold-a@example.test'),
  ('71700000-0000-4000-8000-000000000002', 'sold-b@example.test');
insert into public.profiles (id, email, display_name) values
  ('71700000-0000-4000-8000-000000000001', 'sold-a@example.test', 'Sold A'),
  ('71700000-0000-4000-8000-000000000002', 'sold-b@example.test', 'Sold B')
on conflict (id) do nothing;

select set_config('request.jwt.claim.sub', '71700000-0000-4000-8000-000000000001', true);
set local role authenticated;

do $$
declare
  a constant uuid := '71700000-0000-4000-8000-000000000001';
  b constant uuid := '71700000-0000-4000-8000-000000000002';
  statement text;
begin
  -- One sale that used two purchases, then an equal sale the same day.
  insert into public.sold_lots (user_id, symbol, currency, quantity, bought_on, cost, sold_on, proceeds, source, trade_number, fingerprint, piece) values
    (a, 'BHP.AX', 'AUD', 10, '2025-01-10', 400, '2026-02-02', 450, 'import', 'made-up:1', '2026-02-02|BHP.AX|sell|15|45|1', 1),
    (a, 'BHP.AX', 'AUD', 5, '2025-06-10', 210, '2026-02-02', 225, 'import', 'made-up:1', '2026-02-02|BHP.AX|sell|15|45|1', 2),
    (a, 'BHP.AX', 'AUD', 15, '2025-06-10', 630, '2026-02-02', 675, 'import', 'made-up:2', '2026-02-02|BHP.AX|sell|15|45|2', 1);
  -- A sale with no purchase on record.
  insert into public.sold_lots (user_id, symbol, currency, quantity, sold_on, proceeds, source, fingerprint)
    values (a, 'AMD', 'USD', 3, '2026-03-02', 300, 'log', '2026-03-02|AMD|sell|3|100|1');

  -- Two numbers are two sales, whatever else is equal.
  insert into public.sold_lots (user_id, symbol, currency, quantity, sold_on, proceeds, source, trade_number, fingerprint)
    values (a, 'BHP.AX', 'AUD', 15, '2026-02-02', 675, 'import', 'made-up:3', '2026-02-02|BHP.AX|sell|15|45|1');

  -- The same sale again: by its number under another fingerprint, and by its fingerprint where neither has a number.
  begin
    insert into public.sold_lots (user_id, symbol, currency, quantity, sold_on, proceeds, source, trade_number, fingerprint)
      values (a, 'BHP.AX', 'AUD', 10, '2026-02-02', 450, 'import', 'made-up:1', 'another');
    raise exception 'a trade number was saved twice';
  exception when unique_violation then null;
  end;
  begin
    insert into public.sold_lots (user_id, symbol, currency, quantity, sold_on, proceeds, source, fingerprint)
      values (a, 'AMD', 'USD', 3, '2026-03-02', 300, 'import', '2026-03-02|AMD|sell|3|100|1');
    raise exception 'a fingerprint was saved twice';
  exception when unique_violation then null;
  end;

  -- An undone sale stays, and the sale can be saved again.
  update public.sold_lots set undone_at = now() where fingerprint = '2026-03-02|AMD|sell|3|100|1';
  insert into public.sold_lots (user_id, symbol, currency, quantity, bought_on, cost, sold_on, proceeds, source, fingerprint)
    values (a, 'AMD', 'USD', 3, '2026-01-05', 270, '2026-03-02', 300, 'import', '2026-03-02|AMD|sell|3|100|1');
  if (select count(*) from public.sold_lots) <> 6 then raise exception 'expected 6 rows, found %', (select count(*) from public.sold_lots); end if;

  -- A figure cannot be changed, a row cannot be deleted, and nothing can be saved for someone else.
  foreach statement in array array[
    'update public.sold_lots set cost = 1',
    'delete from public.sold_lots',
    format('insert into public.sold_lots (user_id, symbol, currency, quantity, sold_on, proceeds, source, fingerprint) values (%L, ''AMD'', ''USD'', 1, ''2026-03-02'', 1, ''log'', ''x'')', b)
  ] loop
    begin
      execute statement;
      raise exception 'this was allowed: %', statement;
    exception when insufficient_privilege then null;
    end;
  end loop;

  -- Rows that cannot be a sale.
  foreach statement in array array[
    $v$'AMD', 'USD', 0, '2026-01-05', 1, '2026-03-02', 1$v$,
    $v$'AMD', 'USD', 1, '2026-03-03', 1, '2026-03-02', 1$v$,
    $v$'AMD', 'USD', 1, '2026-01-05', 0, '2026-03-02', 1$v$,
    $v$'AMD', 'pence', 1, '2026-01-05', 1, '2026-03-02', 1$v$
  ] loop
    begin
      execute format('insert into public.sold_lots (user_id, symbol, currency, quantity, bought_on, cost, sold_on, proceeds, source, fingerprint) values (%L, %s, ''log'', ''bad'')', a, statement);
      raise exception 'this was saved: %', statement;
    exception when check_violation then null;
    end;
  end loop;

  perform set_config('request.jwt.claim.sub', b::text, true);
  if exists (select 1 from public.sold_lots) then raise exception 'one account can read another''s sales'; end if;
  update public.sold_lots set undone_at = now();
  perform set_config('request.jwt.claim.sub', a::text, true);
  if (select count(*) from public.sold_lots where undone_at is null) <> 5 then raise exception 'one account undid another''s sales'; end if;
end $$;

reset role;

do $$
begin
  if has_table_privilege('anon', 'public.sold_lots', 'select') then raise exception 'sold_lots can be read without signing in'; end if;
  delete from auth.users where id = '71700000-0000-4000-8000-000000000001';
  if exists (select 1 from public.sold_lots) then raise exception 'sales outlived the account'; end if;
end $$;

rollback;
