-- 115_undo_keeps_account_changes.sql
-- Undo on an account (undo_trade_log, 093) put the lot back to its figures from before the buy without
-- checking the lot was still as the buy left it, so an edit, an import over it or shares added since were
-- overwritten. This is the account side of the device rule in src/lib/local-trades.ts (PR #1120).
--
-- log_buy_trade now also keeps the lot's figures as the buy left it (after_*), and leaves the reader's
-- notes alone when it adds to a lot they already hold, as the device does (093 wrote "Updated from chat
-- trade log" over them). A lot the buy opens still gets "Created from chat trade log". undo_trade_log
-- locks the lot row and:
--   - puts the lot's figures back exactly (093's restore) only while they still equal the after copy.
--     Notes do not count, and are never touched;
--   - when the reader changed a figure since, takes off only the trade's own shares and keeps the
--     reader's average, fee, day and notes, with a note saying so;
--   - when the trade's lot is still active, uses it and leaves any other lot of the symbol alone;
--   - when the trade's lot is inactive or gone and exactly one other active lot of the symbol exists
--     (an import replaces lots), applies that rule to it and says the holding was replaced;
--   - when no active lot is left, does not bring one back, and says so and that the cash came back;
--   - refuses, changing nothing (the exception rolls back the whole call, cash included), when fewer
--     shares are left than the buy bought, when the lot has no share count, or when the trade's lot is
--     gone and two or more active lots hold the symbol (Lyra cannot tell which to take from). Exactly
--     zero left closes the lot and says so.
-- The cash comes back whenever the undo goes ahead, as before. The result gains `note` (null when none).
--
-- Rows from before this migration have no after copy. Nothing is derived for them: undo refuses them,
-- changing nothing. There are none on production (no account has logged a trade yet); this is to be
-- checked again right before the migration is applied.
--
-- APPLY ORDER: #1120 must be live first. Before it, chat marks a refused undo as undone, and this
-- migration adds refusals.
--
-- NOT APPLIED: drafted for review. Idempotent: add column if not exists, create or replace, same
-- signatures and grants as 093.

alter table public.user_trade_logs add column if not exists after_quantity numeric;
alter table public.user_trade_logs add column if not exists after_average_buy_price numeric;
alter table public.user_trade_logs add column if not exists after_brokerage_fee numeric;
alter table public.user_trade_logs add column if not exists after_purchase_date date;

create or replace function public.log_buy_trade(
  p_symbol text,
  p_notional numeric,
  p_quantity_delta numeric,
  p_fill_price numeric,
  p_source text default 'chat',
  p_raw_text text default null,
  p_currency text default 'USD',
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
  v_currency text := upper(trim(coalesce(p_currency, 'USD')));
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

  select cash_available
    into v_cash
    from public.operator_profiles
    where user_id = v_user
    for update;

  if v_cash is null then
    raise exception 'Set available cash in onboarding before logging trades.';
  end if;

  -- Base currency lives in profiles (profiles.id = auth user id), written by the account API.
  select coalesce(base_currency, 'USD')
    into v_base_currency
    from public.profiles
    where id = v_user;
  v_base_currency := coalesce(v_base_currency, 'USD');

  -- Cross-currency guard: cash is held in the base currency; logging a trade priced in another
  -- currency would corrupt the cash pool + average cost. Reject clearly until FX conversion exists.
  if v_currency <> upper(v_base_currency) then
    raise exception 'Cross-currency trade not supported yet: % trades in %, but your account is in %. Adjust the holding in Portfolio manually for now.', v_symbol, v_currency, upper(v_base_currency);
  end if;

  if v_cash < p_notional + v_fee then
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

  v_cash_after := round(v_cash - p_notional - v_fee, 4);

  update public.operator_profiles
    set cash_available = v_cash_after, updated_at = now()
    where user_id = v_user;

  insert into public.user_trade_logs (
    user_id, portfolio_position_id, symbol, side, notional_value, quantity_delta, fill_price,
    cash_delta, previous_cash_available, previous_quantity, previous_average_buy_price, currency, source, raw_text,
    fee, traded_on, previous_brokerage_fee, previous_purchase_date,
    after_quantity, after_average_buy_price, after_brokerage_fee, after_purchase_date
  )
  values (
    v_user, v_position_id, v_symbol, 'buy', round(p_notional, 4), round(p_quantity_delta, 6), round(p_fill_price, 4),
    -round(p_notional + v_fee, 4), v_cash, v_previous_quantity, v_previous_average, v_currency,
    nullif(trim(coalesce(p_source, 'chat')), ''), p_raw_text,
    v_fee, v_day, v_previous_fee, v_previous_date,
    v_after.quantity, v_after.average_buy_price, v_after.brokerage_fee, v_after.purchase_date
  )
  returning id into v_log_id;

  return jsonb_build_object(
    'id', v_log_id, 'symbol', v_symbol, 'notional', round(p_notional, 4), 'quantity', round(p_quantity_delta, 6),
    'fillPrice', round(p_fill_price, 4), 'cashAvailable', v_cash_after, 'currency', v_currency, 'portfolioPositionId', v_position_id,
    'fee', v_fee, 'tradedOn', v_day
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

  v_restored_cash := round(coalesce(v_current_cash, 0) - v_log.cash_delta, 4);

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
    -- Removed since: never brought back. The cash still comes back below.
    v_note := format('You removed %s after this trade, so Lyra did not bring it back. The cash it took is back in your available cash.', v_log.symbol);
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

  update public.operator_profiles
    set cash_available = v_restored_cash,
        updated_at = now()
    where user_id = v_user;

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
