-- 149_log_sell_trade.sql
-- A signed-in person can record a sale they made. Until now the trade log took buys only (023): there was no
-- way to say "I sold 10 NVDA at $180", so a sale was shown by editing or removing the holding by hand, and the
-- cash and the result of the sale were never kept.
--
-- This RECORDS a sale the person says they made. It places no order and talks to no broker.
--
-- WHAT IT ADDS
--   1. user_trade_logs.side may be 'sell' as well as 'buy'. The check from 023 is replaced by one that allows
--      both. No row is changed, and every row already there passes the new check.
--   2. public.log_sell_trade: takes the shares off the person's open holding, adds the sale's money (less a
--      fee) to their available cash, and writes one row in user_trade_logs.
--   3. public.undo_sell_trade: puts a sale back.
--
-- THE RULES OF A SALE (each refusal saves nothing: one transaction)
--   * Signed in. The holding, the cash and the log row are the caller's own (auth.uid()).
--   * Never more than held. Selling a name not held is refused.
--   * The same currency rule as a buy (116): the share's currency must be known, the person's own currency must
--     be saved, and the two must match. Nothing is read as US dollars.
--   * Available cash must be set, as for a buy.
--   * The day cannot be in the future, nor before the holding's own purchase day when it has one. With no day
--     given the database's own date is used and checked the same way; the app always sends the person's own day.
--   * SHARE SPLITS ARE NOT HANDLED HERE. A holding stays in the shares it was bought in, and this function
--     compares the count it is given with the stored one. The app refuses a sale before calling this when a split
--     may sit between the two (POST /api/trades, splitInTheWay). A caller that skips the app gets no such check.
--   * A name held in more than one open lot is refused: Lyra cannot tell which lot was sold.
--   * The average cost, the fees and the purchase day of the shares still held do not move: a sale says nothing
--     about what the rest cost. Selling everything closes the holding (is_active = false) and keeps its row and
--     its figures, as removing it on Portfolio does.
--
-- WHAT THE ROW HOLDS, for the trade log, the goal card and broker-file work to read
--   side 'sell'; quantity_delta is MINUS the shares sold; notional_value is shares x price; cash_delta is PLUS
--   the money received (notional less fee); fee; traded_on; fill_price; previous_quantity and
--   previous_average_buy_price are the holding just before the sale, and previous_brokerage_fee its buying fees.
--   The result of a sale before buying fees is (fill_price - previous_average_buy_price) x shares sold - fee, and
--   is not known when the average is empty. Lyra's cost of a holding also counts its buying fees (costOf in
--   src/lib/portfolio-totals.ts), so a reader of this row must take the sold shares' part of
--   previous_brokerage_fee off as well, or it overstates the result. NOTE: after a part sale the whole buying
--   fee stays on the shares still held; the broker-file import shares it out instead.
--   The four after_ columns (115) are left EMPTY on a sale, on purpose: undo_trade_log refuses a row with no
--   after copy and changes nothing, so the buy undo can never be run on a sale. undo_sell_trade needs no copy:
--   a sale moves only the share count, so the holding it left is worked from previous_quantity and quantity_delta.
--
-- WHAT IT GRANTS, AND TO WHOM
--   execute on log_sell_trade and undo_sell_trade to `authenticated` only; revoked from public and anon.
--   Both are security invoker, so row level security on portfolio_positions, operator_profiles and
--   user_trade_logs still decides what the caller may read and write. No policy is added, changed or dropped.
--
-- Additive otherwise: no column, default, policy, grant, existing function or existing row is changed.
-- log_buy_trade, log_buy_trade_day_unknown and undo_trade_log are not touched. The app on main never writes a
-- sale, so it works the same before and after.
-- APPLY ORDER: before the app that calls it. NOT APPLIED here: Lyra-comms applies it.
-- Idempotent: the check is dropped if there and added again; create or replace keeps each signature.
-- To reverse (only while no sale row exists): drop function public.undo_sell_trade(uuid);
--   drop function public.log_sell_trade(text, numeric, numeric, text, text, text, numeric, date);
--   alter table public.user_trade_logs drop constraint user_trade_logs_side_check;
--   alter table public.user_trade_logs add constraint user_trade_logs_side_check check (side in ('buy'));

alter table public.user_trade_logs drop constraint if exists user_trade_logs_side_check;
alter table public.user_trade_logs add constraint user_trade_logs_side_check check (side in ('buy', 'sell'));

create or replace function public.log_sell_trade(
  p_symbol text,
  p_quantity numeric,
  p_fill_price numeric,
  p_source text default 'chat',
  p_raw_text text default null,
  p_currency text default null,
  p_fee numeric default 0,
  p_traded_on date default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_symbol text := upper(trim(coalesce(p_symbol, '')));
  v_currency text := nullif(upper(trim(coalesce(p_currency, ''))), '');
  v_base_currency text;
  v_fee numeric := round(coalesce(p_fee, 0), 4);
  v_day date := coalesce(p_traded_on, current_date);
  v_quantity numeric := round(p_quantity, 6);
  v_price numeric := round(p_fill_price, 4);
  v_notional numeric;
  v_cash numeric;
  v_cash_after numeric;
  v_lots integer;
  v_position record;
  v_left numeric;
  v_log_id uuid;
begin
  if v_user is null then
    raise exception 'Sign in to log trades.';
  end if;

  -- Postgres sorts NaN above every number, so the upper bound (the app's own limit on a price) refuses NaN and
  -- Infinity too; a share count of NaN is more than anything held, and is refused there.
  if v_symbol = '' or v_quantity is null or v_quantity <= 0 or v_price is null or v_price <= 0 or v_price > 100000000 then
    raise exception 'Provide a valid sale: the shares sold and the price of each.';
  end if;
  v_notional := round(v_quantity * v_price, 4);

  if v_fee < 0 then
    raise exception 'A fee cannot be negative.';
  end if;
  if v_fee > v_notional then
    raise exception 'A fee cannot be more than the sale itself.';
  end if;
  -- The route holds the reader to THEIR today. Here the bound is the latest date anywhere on earth (UTC+14).
  if v_day > (now() at time zone 'Etc/GMT-14')::date then
    raise exception 'A trade cannot be dated in the future.';
  end if;

  if v_currency is null then
    raise exception 'Lyra could not tell which currency % trades in, so this sale was not logged.', v_symbol;
  end if;

  select cash_available
    into v_cash
    from public.operator_profiles
    where user_id = v_user
    for update;
  if v_cash is null then
    raise exception 'Set available cash in onboarding before logging trades.';
  end if;

  select nullif(upper(trim(coalesce(base_currency, ''))), '')
    into v_base_currency
    from public.profiles
    where id = v_user;
  if v_base_currency is null then
    raise exception 'Your currency isn''t set, so this sale was not logged. Set it in Your money.';
  end if;
  -- The same guard as a buy: cash is held in one currency, and a sale priced in another would corrupt it.
  if v_currency <> v_base_currency then
    raise exception 'Cross-currency trade not supported yet: % trades in %, but your account is in %. Adjust the holding in Portfolio manually for now.', v_symbol, v_currency, v_base_currency;
  end if;

  select count(*)
    into v_lots
    from public.portfolio_positions
    where user_id = v_user
      and symbol = v_symbol
      and is_active = true;
  if v_lots = 0 then
    raise exception 'You do not hold %, so there is nothing to sell.', v_symbol;
  end if;
  if v_lots > 1 then
    raise exception 'You hold % in more than one lot, so Lyra can''t tell which the sale came from. Nothing was changed: take the shares off the right lot in Portfolio.', v_symbol;
  end if;

  select id, quantity, average_buy_price, brokerage_fee, purchase_date
    into v_position
    from public.portfolio_positions
    where user_id = v_user
      and symbol = v_symbol
      and is_active = true
    for update;
  if not found or v_position.quantity is null then
    raise exception 'Your % holding has no share count, so Lyra can''t take a sale off it. Nothing was changed.', v_symbol;
  end if;
  if v_quantity > v_position.quantity then
    raise exception 'You hold % %, so you cannot sell %.', trim_scale(v_position.quantity), v_symbol, trim_scale(v_quantity);
  end if;
  if v_position.purchase_date is not null and v_day < v_position.purchase_date then
    raise exception 'Your % was bought on %, so a sale cannot be dated before that.', v_symbol, v_position.purchase_date;
  end if;

  v_left := round(v_position.quantity - v_quantity, 6);
  if v_left <= 0 then
    -- Everything sold: the holding is closed and its row and figures are kept.
    update public.portfolio_positions
      set is_active = false, updated_at = now()
      where id = v_position.id
        and user_id = v_user;
  else
    update public.portfolio_positions
      set quantity = v_left, updated_at = now()
      where id = v_position.id
        and user_id = v_user;
  end if;

  v_cash_after := round(v_cash + v_notional - v_fee, 4);
  update public.operator_profiles
    set cash_available = v_cash_after, updated_at = now()
    where user_id = v_user;

  -- after_quantity and the other after_ columns stay empty on a sale: see the head of this file.
  insert into public.user_trade_logs (
    user_id, portfolio_position_id, symbol, side, notional_value, quantity_delta, fill_price,
    cash_delta, previous_cash_available, previous_quantity, previous_average_buy_price, currency, source, raw_text,
    fee, traded_on, previous_brokerage_fee, previous_purchase_date
  )
  values (
    v_user, v_position.id, v_symbol, 'sell', v_notional, -v_quantity, v_price,
    round(v_notional - v_fee, 4), v_cash, v_position.quantity, v_position.average_buy_price, v_currency,
    nullif(trim(coalesce(p_source, 'chat')), ''), p_raw_text,
    v_fee, v_day, v_position.brokerage_fee, v_position.purchase_date
  )
  returning id into v_log_id;

  return jsonb_build_object(
    'id', v_log_id, 'symbol', v_symbol, 'side', 'sell', 'notional', v_notional, 'quantity', v_quantity,
    'fillPrice', v_price, 'cashAvailable', v_cash_after, 'currency', v_currency, 'portfolioPositionId', v_position.id,
    'fee', v_fee, 'tradedOn', v_day, 'sharesLeft', greatest(v_left, 0), 'averageBuyPrice', v_position.average_buy_price
  );
end;
$$;

revoke all on function public.log_sell_trade(text, numeric, numeric, text, text, text, numeric, date) from public, anon;
grant execute on function public.log_sell_trade(text, numeric, numeric, text, text, text, numeric, date) to authenticated;

create or replace function public.undo_sell_trade(p_log_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_log record;
  v_pos record;
  v_cash numeric;
  v_cash_after numeric;
  v_sold numeric;
  v_closed boolean;
  v_note text;
begin
  if v_user is null then
    raise exception 'Sign in to undo trades.';
  end if;

  select *
    into v_log
    from public.user_trade_logs
    where id = p_log_id
      and user_id = v_user
    for update;
  if not found or v_log.status <> 'applied' or v_log.side <> 'sell' then
    raise exception 'Trade log is not undoable.';
  end if;

  -- The cash row is locked BEFORE the order check below. Every buy and sale takes this lock first, so a trade on
  -- the same name being saved at this moment finishes before the check looks, and the check then sees it. Looked
  -- for the other way round, the undo would see no newer trade, wait for the lock, and carry on without looking again.
  select cash_available
    into v_cash
    from public.operator_profiles
    where user_id = v_user
    for update;

  -- The same order rule as undo_trade_log: the newest trade on a name is undone first.
  if exists (
    select 1
      from public.user_trade_logs nl
      where nl.user_id = v_user
        and nl.symbol = v_log.symbol
        and nl.status = 'applied'
        and (nl.created_at > v_log.created_at or (nl.created_at = v_log.created_at and nl.id <> v_log.id and nl.id > v_log.id))
  ) then
    raise exception 'Undo trades in reverse order - there is a newer applied trade on % to undo first.', v_log.symbol;
  end if;
  v_cash_after := round(coalesce(v_cash, 0) - v_log.cash_delta, 4);
  if v_cash_after < 0 then
    raise exception 'Your available cash is less than this sale added, so Lyra can''t undo it. Nothing was changed.';
  end if;

  v_sold := abs(v_log.quantity_delta);
  v_closed := round(v_log.previous_quantity - v_sold, 6) <= 0;

  select id, quantity, is_active
    into v_pos
    from public.portfolio_positions
    where id = v_log.portfolio_position_id
      and user_id = v_user
    for update;

  if v_closed then
    -- The sale closed the holding. It is opened again only if it is exactly as the sale left it.
    if not found or v_pos.is_active or v_pos.quantity is distinct from v_log.previous_quantity then
      raise exception 'Your % holding has changed since this sale, so Lyra can''t put the shares back. Nothing was changed.', v_log.symbol;
    end if;
    if exists (select 1 from public.portfolio_positions
                 where user_id = v_user and symbol = v_log.symbol and is_active = true) then
      raise exception 'You hold % again since this sale, so Lyra can''t put the shares back beside it. Nothing was changed.', v_log.symbol;
    end if;
    update public.portfolio_positions
      set is_active = true, updated_at = now()
      where id = v_pos.id
        and user_id = v_user;
  else
    if not found or not v_pos.is_active or v_pos.quantity is null then
      raise exception 'Your % holding was removed or replaced since this sale, so Lyra can''t put the shares back. Nothing was changed.', v_log.symbol;
    end if;
    if v_pos.quantity is distinct from round(v_log.previous_quantity - v_sold, 6) then
      v_note := format('You changed %s after this sale, so Lyra only added the sale''s shares back. Check its share count.', v_log.symbol);
    end if;
    update public.portfolio_positions
      set quantity = round(v_pos.quantity + v_sold, 6), updated_at = now()
      where id = v_pos.id
        and user_id = v_user;
  end if;

  update public.operator_profiles
    set cash_available = v_cash_after, updated_at = now()
    where user_id = v_user;

  update public.user_trade_logs
    set status = 'undone', undone_at = now()
    where id = v_log.id
      and user_id = v_user;

  return jsonb_build_object('id', v_log.id, 'symbol', v_log.symbol, 'cashAvailable', v_cash_after, 'note', v_note);
end;
$$;

revoke all on function public.undo_sell_trade(uuid) from public, anon;
grant execute on function public.undo_sell_trade(uuid) to authenticated;
