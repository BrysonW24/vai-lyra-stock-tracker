-- 098_add_holdings_if_absent.sql
-- Follow-up from the check of pull requests 411 and 419. Setup's save (PUT /api/portfolio) only adds
-- tickers the account does not already hold, but it did that as a read and then an insert, two
-- separate requests to the database. Two setup runs on one account at the same moment (two tabs, a
-- double press) could both read "not held" and both insert the same ticker.
--
-- This adds ONE function that does the read and the insert under a per-account lock, so a second
-- call waits for the first and then sees its rows as already held.
--
-- What it deliberately does NOT do: add a unique index on (user, symbol). A book may hold several
-- lots of one ticker (uq_portfolio_positions_lot in 007 is on user, symbol, purchase date and price;
-- POST /api/portfolio adds a second lot; every screen sums lots). No index changes, no rows change,
-- nothing to merge, nothing to count first.
--
--   * SECURITY INVOKER: it runs as the caller, so row-level security on portfolio_positions applies.
--   * It acts only for auth.uid(). There is no user id argument to trust.
--   * search_path is empty; every table and function it touches is written with its schema.
--   * The lock is a transaction-level advisory lock on a 64-bit hash of a fixed namespace plus the
--     user id, so it cannot meet another feature's lock and is released when the call ends.
--   * "Held" means an ACTIVE row. A holding that was removed (is_active = false) is not held.
--   * Every row of a ticker that was not held before the call is inserted, so two lots of a new
--     ticker typed together are both kept.
--   * A price that is null or left out is saved as no cost. A quantity or a price that is not above
--     zero is refused, and then nothing in the call is saved.
--   * Execute: signed-in accounts only. Not PUBLIC, not anon (see 092 for why the default is revoked).
--
-- The web app calls it and falls back to its old read-then-insert, with a logged warning, when the
-- function is not installed, so the code may ship before or after this is applied.
-- Applied to the live database on 11 Dec 2026. Safe to re-run: create or replace, and the grants are idempotent.

create or replace function public.add_holdings_if_absent(p_holdings jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_added text[];
  v_held text[];
  v_inserted integer;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if p_holdings is null or pg_catalog.jsonb_typeof(p_holdings) <> 'array' then
    raise exception 'holdings must be an array' using errcode = '22023';
  end if;

  -- One save at a time for this account. Held until the transaction (this call) ends.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('lyra.add_holdings_if_absent:' || v_user::text, 0)
  );

  -- Empty text is read as no value before any cast, so a blank price is "no cost" and never a cast error.
  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_holdings) as t(item)
    where nullif(pg_catalog.btrim(t.item ->> 'symbol'), '') is null
       or coalesce(nullif(pg_catalog.btrim(t.item ->> 'quantity'), '')::numeric, 0) <= 0
       or nullif(pg_catalog.btrim(t.item ->> 'average_buy_price'), '')::numeric <= 0
  ) then
    raise exception 'every holding needs a symbol, a quantity above zero, and a price above zero or no price' using errcode = '22023';
  end if;

  with typed as (
    select
      pg_catalog.upper(pg_catalog.btrim(t.item ->> 'symbol')) as symbol,
      nullif(pg_catalog.btrim(t.item ->> 'quantity'), '')::numeric as quantity,
      nullif(pg_catalog.btrim(t.item ->> 'average_buy_price'), '')::numeric as average_buy_price,
      greatest(coalesce(nullif(pg_catalog.btrim(t.item ->> 'brokerage_fee'), '')::numeric, 0), 0) as brokerage_fee,
      nullif(pg_catalog.btrim(t.item ->> 'purchase_date'), '')::date as purchase_date,
      nullif(t.item ->> 'notes', '') as notes,
      t.ord
    from pg_catalog.jsonb_array_elements(p_holdings) with ordinality as t(item, ord)
  ),
  held as (
    select distinct typed.symbol
    from typed
    where exists (
      select 1
      from public.portfolio_positions p
      where p.user_id = v_user and p.symbol = typed.symbol and p.is_active
    )
  ),
  put as (
    insert into public.portfolio_positions (user_id, symbol, quantity, average_buy_price, brokerage_fee, purchase_date, notes, is_active)
    select v_user, typed.symbol, typed.quantity, typed.average_buy_price, typed.brokerage_fee, typed.purchase_date, typed.notes, true
    from typed
    where typed.symbol not in (select held.symbol from held)
    order by typed.ord
    returning symbol
  )
  select
    coalesce((select pg_catalog.array_agg(distinct put.symbol order by put.symbol) from put), '{}'::text[]),
    coalesce((select pg_catalog.array_agg(held.symbol order by held.symbol) from held), '{}'::text[]),
    (select pg_catalog.count(*)::integer from put)
  into v_added, v_held, v_inserted;

  return pg_catalog.jsonb_build_object('added', pg_catalog.to_jsonb(v_added), 'already_held', pg_catalog.to_jsonb(v_held), 'inserted', v_inserted);
end;
$$;

revoke all on function public.add_holdings_if_absent(jsonb) from public, anon;
grant execute on function public.add_holdings_if_absent(jsonb) to authenticated;
