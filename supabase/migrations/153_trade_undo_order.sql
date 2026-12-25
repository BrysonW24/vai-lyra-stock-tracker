-- 153_trade_undo_order.sql
-- The order in which logged trades are undone: on each name, the newest saved trade first.
--
-- WHAT IT DOES
--   1. user_trade_logs.created_at is, by default, the moment a trade is saved. log_buy_trade and log_sell_trade write
--      their row while they hold the person's cash lock, so one person's trades are stamped in the order they are saved.
--      Neither function is changed: they leave the column to its default.
--   2. undo_trade_log locks the person's cash row, then checks the order, then reads the holding. A trade on the same
--      name that is being saved at that moment is finished first and counts as newer. This is undo_sell_trade's order.
--
-- WHAT STAYS THE SAME
--   Every other line of undo_trade_log is 115's: its signature, security invoker, search_path, figures, refusals, notes
--   and answer. Execute stays with `authenticated` only. Row level security is as it was.
--
-- No table, column, index or policy is added, and no saved row is read or changed: a new default is for new rows only.
-- SAFE WHILE THE APP IS LIVE: the default is changed in the catalogue alone, with no table scan or rewrite. It needs the
-- table to itself for a moment and waits 5 seconds at most for it; past that it stops with nothing changed, and can be
-- run again. The app calls the same functions in the same way before and after.
-- APPLY ORDER: after 149. NOT APPLIED here: Lyra-comms applies it.
-- Idempotent: setting the same default again is a no-op, and create or replace keeps the one signature.
-- Proven by scripts/trade-undo-order.sh, run by migrate-from-zero.sh, with two sessions at once.
-- To reverse: alter table public.user_trade_logs alter column created_at set default now(); then run 115's
--   create or replace function public.undo_trade_log again with its revoke and grant lines.

do $$ begin
  perform set_config('lock_timeout', '5s', true);
  alter table public.user_trade_logs alter column created_at set default clock_timestamp();
end $$;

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

  -- The cash row is locked first, then the order is read. Every buy, sale and undo takes this lock, so a trade being
  -- saved at this moment is finished, and seen, before the order is decided. undo_sell_trade (149) does the same.
  select cash_available
    into v_current_cash
    from public.operator_profiles
    where user_id = v_user
    for update;

  -- The newest applied trade on a name is undone first.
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

  v_restored_cash := round(coalesce(v_current_cash, 0) - v_log.cash_delta, 4);

  -- A row with no after copy (115) has nothing to check the holding against, so it is refused.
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
