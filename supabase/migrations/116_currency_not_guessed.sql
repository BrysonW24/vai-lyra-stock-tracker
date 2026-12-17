-- 116_currency_not_guessed.sql
-- A missing currency was read as US dollars in three places in the database: the profiles.base_currency
-- default (002), and log_buy_trade's coalesce of the saved currency and of the trade's own currency (027,
-- 088, 093, 115). Live, 3 of 4 accounts hold USD and one AUD, and Lyra cannot tell a chosen USD from the
-- default, so no existing row is changed here (a question for the founder, not this file).
--
-- After this migration:
--   - profiles.base_currency has no default. A new account starts with none, until the reader picks one.
--     The sign-up trigger (handle_new_user, 017/018) never named a currency, so it now leaves it empty
--     with no change of its own. The account API writes one only when one is sent (src/app/api/account).
--   - log_buy_trade refuses a trade whose own currency is not given (p_currency now defaults to null;
--     the trades route already says it does not know rather than sending one).
--   - log_buy_trade with no saved currency logs the trade, leaves the cash exactly as it is, records a
--     cash_delta of 0 (so undo gives back nothing it did not take) and returns cashKept true with a
--     reason the form can show. With a saved currency it behaves as 115 does.
--   - undo_trade_log (built on 115's) gives cash back and says "The cash it took is back" only when the
--     trade took cash. A trade logged with the cash left alone is undone with the cash untouched. Every
--     other behaviour, the signature, security invoker, search_path and grants are 115's.
--   - log_buy_trade asks for available cash only when the trade will take it.
--   - Every reader of the column already treats null as "not set" (CurrencyNotSet, the AI context,
--     /api/onboarding, goal_standing.py), so a null shows as not set, never as a guess.
--
-- Built on 115's log_buy_trade (after_* columns kept). APPLY ORDER: after 115.
-- NOT APPLIED: drafted for review. Idempotent: alter ... drop default, create or replace with the same
-- signature and grants as 093/115.
--
-- To reverse: alter table public.profiles alter column base_currency set default 'USD'; then re-run 115's
-- create or replace of public.log_buy_trade and public.undo_trade_log with their revoke/grant lines. None of
-- this touches a row. (Rows logged under 116 with cash_delta 0 then undo through 115's code, which gives back
-- 0 and leaves an empty cash at 0; its "removed" note would wrongly say cash came back.)

-- Nullable in every migration since 002; drop not null too, so no drift on the live table can make a new
-- sign-up fail once the default is gone. Both are no-ops when already so.
alter table public.profiles alter column base_currency drop default;
alter table public.profiles alter column base_currency drop not null;

create or replace function public.log_buy_trade(
  p_symbol text,
  p_notional numeric,
  p_quantity_delta numeric,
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
  v_cash numeric;
  v_cash_after numeric;
  v_base_currency text;
  -- The trade's own currency, as the caller knows it. None is refused, never read as US dollars.
  v_currency text := nullif(upper(trim(coalesce(p_currency, ''))), '');
  -- No saved currency: the trade is logged and the cash is left exactly as it is.
  v_cash_kept boolean := false;
  v_position record;
  v_previous_quantity numeric;
  v_previous_average numeric;
  v_new_quantity numeric;
  v_new_average numeric;
  v_position_id uuid;
  v_log_id uuid;
  v_symbol text := upper(trim(coalesce(p_symbol, '')));
  v_today date := current_date;
  v_fee numeric := round(coalesce(p_fee, 0), 4);
  v_day date := coalesce(p_traded_on, current_date);
  v_previous_fee numeric;
  v_previous_date date;
  v_after record;
begin
  if v_user is null then
    raise exception 'Sign in to log trades.';
  end if;

  if v_fee < 0 then
    raise exception 'A fee cannot be negative.';
  end if;
  -- The route holds the reader to THEIR today. Here the bound is the latest date anywhere on earth
  -- (UTC+14), so a reader ahead of UTC is never refused for typing their own today.
  if v_day > (now() at time zone 'Etc/GMT-14')::date then
    raise exception 'A trade cannot be dated in the future.';
  end if;

  if v_symbol = '' or p_notional is null or p_notional <= 0 or p_quantity_delta is null or p_quantity_delta <= 0 or p_fill_price is null or p_fill_price <= 0 then
    raise exception 'Provide a valid buy trade.';
  end if;

  if v_currency is null then
    raise exception 'Lyra does not know which currency % trades in, so this trade was not logged.', v_symbol;
  end if;

  select cash_available
    into v_cash
    from public.operator_profiles
    where user_id = v_user
    for update;

  -- Base currency lives in profiles (profiles.id = auth user id), written only when the reader picks one.
  -- None saved is not read as US dollars: the cash is in a currency nobody named, so it is left alone.
  select nullif(upper(trim(coalesce(base_currency, ''))), '')
    into v_base_currency
    from public.profiles
    where id = v_user;
  v_cash_kept := v_base_currency is null;

  -- Cash is needed only when the trade takes it. A trade that leaves it alone does not ask for it.
  if v_cash is null and not v_cash_kept then
    raise exception 'Set available cash in onboarding before logging trades.';
  end if;

  -- Cross-currency guard: cash is held in the base currency; logging a trade priced in another
  -- currency would corrupt the cash pool + average cost. Reject clearly until FX conversion exists.
  if not v_cash_kept and v_currency <> v_base_currency then
    raise exception 'Cross-currency trade not supported yet: % trades in %, but your account is in %. Adjust the holding in Portfolio manually for now.', v_symbol, v_currency, v_base_currency;
  end if;

  if not v_cash_kept and v_cash < p_notional + v_fee then
    raise exception 'Not enough available cash. You have %.', round(v_cash, 2);
  end if;

  select id, quantity, average_buy_price, brokerage_fee, purchase_date
    into v_position
    from public.portfolio_positions
    where user_id = v_user
      and symbol = v_symbol
      and is_active = true
    order by created_at
    limit 1
    for update;

  if found then
    v_previous_quantity := v_position.quantity;
    v_previous_average := v_position.average_buy_price;
    v_previous_fee := v_position.brokerage_fee;
    v_previous_date := v_position.purchase_date;
    v_new_quantity := round(coalesce(v_previous_quantity, 0) + p_quantity_delta, 6);
    v_new_average := case
      when coalesce(v_previous_quantity, 0) > 0 and v_previous_average is not null
        then round(((v_previous_quantity * v_previous_average) + p_notional) / v_new_quantity, 4)
      else round(p_fill_price, 4)
    end;

    update public.portfolio_positions
      set quantity = v_new_quantity,
          average_buy_price = v_new_average,
          currency = v_currency,
          -- The fee joins the lot's fees (cost is average x shares + fees). purchase_date only moves
          -- EARLIER, to a typed day before the lot's first buy: more shares into a held lot never make it new.
          brokerage_fee = coalesce(brokerage_fee, 0) + v_fee,
          purchase_date = case when p_traded_on is not null then least(coalesce(purchase_date, p_traded_on), p_traded_on) else purchase_date end,
          -- The reader's notes are theirs: a buy into a lot they hold leaves them alone.
          is_active = true,
          updated_at = now()
      where id = v_position.id
        and user_id = v_user
      returning id, quantity, average_buy_price, brokerage_fee, purchase_date into v_after;
    v_position_id := v_after.id;
  else
    insert into public.portfolio_positions (
      user_id, symbol, quantity, average_buy_price, brokerage_fee, currency, purchase_date, notes, is_active
    )
    values (
      v_user, v_symbol, round(p_quantity_delta, 6), round(p_fill_price, 4), v_fee, v_currency, v_day,
      'Created from chat trade log on ' || v_today::text, true
    )
    returning id, quantity, average_buy_price, brokerage_fee, purchase_date into v_after;
    v_position_id := v_after.id;
  end if;

  if v_cash_kept then
    v_cash_after := v_cash;
  else
    v_cash_after := round(v_cash - p_notional - v_fee, 4);

    update public.operator_profiles
      set cash_available = v_cash_after, updated_at = now()
      where user_id = v_user;
  end if;

  insert into public.user_trade_logs (
    user_id, portfolio_position_id, symbol, side, notional_value, quantity_delta, fill_price,
    cash_delta, previous_cash_available, previous_quantity, previous_average_buy_price, currency, source, raw_text,
    fee, traded_on, previous_brokerage_fee, previous_purchase_date,
    after_quantity, after_average_buy_price, after_brokerage_fee, after_purchase_date
  )
  values (
    v_user, v_position_id, v_symbol, 'buy', round(p_notional, 4), round(p_quantity_delta, 6), round(p_fill_price, 4),
    case when v_cash_kept then 0 else -round(p_notional + v_fee, 4) end, v_cash, v_previous_quantity, v_previous_average, v_currency,
    nullif(trim(coalesce(p_source, 'chat')), ''), p_raw_text,
    v_fee, v_day, v_previous_fee, v_previous_date,
    v_after.quantity, v_after.average_buy_price, v_after.brokerage_fee, v_after.purchase_date
  )
  returning id into v_log_id;

  return jsonb_build_object(
    'id', v_log_id, 'symbol', v_symbol, 'notional', round(p_notional, 4), 'quantity', round(p_quantity_delta, 6),
    'fillPrice', round(p_fill_price, 4), 'cashAvailable', v_cash_after, 'currency', v_currency, 'portfolioPositionId', v_position_id,
    'fee', v_fee, 'tradedOn', v_day,
    'cashKept', v_cash_kept,
    'reason', case when v_cash_kept
      then 'Your account has no currency saved, so Lyra logged the trade and left your available cash as it was. Set your currency in Your money to keep your cash in step.'
    end
  );
end;
$$;

revoke all on function public.log_buy_trade(text, numeric, numeric, numeric, text, text, text, numeric, date) from public, anon;
grant execute on function public.log_buy_trade(text, numeric, numeric, numeric, text, text, text, numeric, date) to authenticated;

create or replace function public.undo_trade_log(p_log_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_log record;
  v_pos record;
  v_current_cash numeric;
  v_restored_cash numeric;
  v_left numeric;
  v_note text;
  v_replaced boolean := false;
  v_lot_found boolean;
  v_why text;
  -- 116: a trade logged with no currency saved took no cash (cash_delta 0), so undo gives none back and
  -- does not say it did. Every other trade (cash_delta below 0) is undone exactly as 115 does.
  v_cash_given boolean;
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

  if not found then
    raise exception 'Trade log is not undoable.';
  end if;

  if v_log.status <> 'applied' then
    raise exception 'Trade log is not undoable.';
  end if;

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

  select cash_available
    into v_current_cash
    from public.operator_profiles
    where user_id = v_user
    for update;

  v_cash_given := v_log.cash_delta <> 0;
  v_restored_cash := case when v_cash_given then round(coalesce(v_current_cash, 0) - v_log.cash_delta, 4) else v_current_cash end;

  -- Nothing is derived for a row from before this migration: it has no after copy to check against.
  if v_log.after_quantity is null then
    raise exception 'This trade was logged before Lyra kept a copy of the holding, so Lyra can''t undo it here. Nothing was changed.';
  end if;

  -- The lot is read and changed under its row lock, so nothing can change it between the check and the write.
  select id, quantity, average_buy_price, brokerage_fee, purchase_date, is_active
    into v_pos
    from public.portfolio_positions
    where id = v_log.portfolio_position_id
      and user_id = v_user
    for update;
  v_lot_found := found and v_pos.is_active;

  if not v_lot_found then
    -- The trade's lot is closed or gone. An import replaces lots, so an active lot of the symbol is the
    -- reader's holding now: the changed rule applies to it. With two or more, Lyra cannot tell which.
    if (select count(*) from public.portfolio_positions
          where user_id = v_user and symbol = v_log.symbol and is_active = true) > 1 then
      raise exception 'You hold % in more than one lot, so Lyra can''t tell which to take the shares off. Nothing was changed.', v_log.symbol;
    end if;
    select id, quantity, average_buy_price, brokerage_fee, purchase_date, is_active
      into v_pos
      from public.portfolio_positions
      where user_id = v_user
        and symbol = v_log.symbol
        and is_active = true
      order by created_at
      limit 1
      for update;
    v_lot_found := found;
    v_replaced := found;
  end if;

  if v_lot_found and v_pos.quantity is null then
    raise exception 'Your % holding has no share count, so Lyra can''t undo this trade. Nothing was changed.', v_log.symbol;
  end if;

  if not v_lot_found then
    -- Removed since: never brought back. The cash still comes back below, when the trade took any.
    v_note := case when v_cash_given
      then format('You removed %s after this trade, so Lyra did not bring it back. The cash it took is back in your available cash.', v_log.symbol)
      else format('You removed %s after this trade, so Lyra did not bring it back.', v_log.symbol)
    end;
  elsif not v_replaced
    and v_pos.quantity = v_log.after_quantity
    and v_pos.average_buy_price is not distinct from v_log.after_average_buy_price
    and coalesce(v_pos.brokerage_fee, 0) = coalesce(v_log.after_brokerage_fee, 0)
    and v_pos.purchase_date is not distinct from v_log.after_purchase_date then
    -- Every figure is still as the buy left it (notes do not count): put the figures back exactly, and
    -- leave the reader's notes as they are.
    if v_log.previous_quantity is null or v_log.previous_quantity <= 0 then
      update public.portfolio_positions
        set is_active = false,
            updated_at = now()
        where id = v_pos.id
          and user_id = v_user;
    else
      update public.portfolio_positions
        set quantity = v_log.previous_quantity,
            average_buy_price = v_log.previous_average_buy_price,
            -- A lot with no fee before the buy (NULL) goes back to 0, not left carrying this buy's fee.
            brokerage_fee = coalesce(v_log.previous_brokerage_fee, 0),
            purchase_date = v_log.previous_purchase_date,
            is_active = true,
            updated_at = now()
        where id = v_pos.id
          and user_id = v_user;
    end if;
  else
    -- Changed or replaced since: only the trade's own shares come off, and the reader's average, fee,
    -- day and notes stay. Fewer shares than the buy bought is refused; the exception changes nothing.
    v_left := round(v_pos.quantity - v_log.quantity_delta, 6);
    if v_left < 0 then
      raise exception 'You now hold fewer % shares than this trade bought, so Lyra can''t undo it. Nothing was changed.', v_log.symbol;
    end if;
    v_why := case
      when v_replaced then format('%s was replaced after this trade, so Lyra only took the trade''s shares off the holding that replaced it. Check its average cost.', v_log.symbol)
      else format('You changed %s after this trade, so Lyra only took the trade''s shares off. Check its average cost.', v_log.symbol)
    end;
    if v_left = 0 then
      update public.portfolio_positions
        set is_active = false,
            updated_at = now()
        where id = v_pos.id
          and user_id = v_user;
      v_note := v_why || format(' That left no %s shares, so Lyra removed %s.', v_log.symbol, v_log.symbol);
    else
      update public.portfolio_positions
        set quantity = v_left,
            updated_at = now()
        where id = v_pos.id
          and user_id = v_user;
      v_note := v_why;
    end if;
  end if;

  if v_cash_given then
    update public.operator_profiles
      set cash_available = v_restored_cash,
          updated_at = now()
      where user_id = v_user;
  end if;

  update public.user_trade_logs
    set status = 'undone',
        undone_at = now()
    where id = v_log.id
      and user_id = v_user;

  return jsonb_build_object(
    'id', v_log.id,
    'symbol', v_log.symbol,
    'cashAvailable', v_restored_cash,
    'note', v_note
  );
end;
$$;

revoke all on function public.undo_trade_log(uuid) from public, anon;
grant execute on function public.undo_trade_log(uuid) to authenticated;
