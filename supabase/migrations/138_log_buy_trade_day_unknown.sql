-- 138_log_buy_trade_day_unknown.sql
-- A buy whose day the reader does not know. log_buy_trade writes today when it is given no day, so a new holding
-- logged without one showed today as its purchase day: a return against the index and a tax date counted from a day
-- nobody gave. Ask relies on that ("bought 5 NVDA" is today), so log_buy_trade is left exactly as it is.
--
-- This adds one function beside it. It logs the buy through log_buy_trade, with every check, figure and refusal that
-- function has, then empties the day that was filled in: on the trade, and on the holding when this buy made it.
--   * A holding already held with a day keeps that day.
--   * A holding already held with no day still has none (131).
--   * Undo works as before: it compares the holding with the trade's own after copy, which has no day either.
-- One transaction: a refusal saves nothing, and no reader sees the day in between.
--
-- Additive only. No table, column, default, policy, existing function or existing row is changed. Both day columns
-- already allow an empty value. The app on main never calls this, so it works the same before and after.
-- APPLY ORDER: after 131, and before the app that calls it. NOT APPLIED here: Lyra-comms applies it.
-- Idempotent: create or replace keeps the one signature.
-- To reverse: drop function public.log_buy_trade_day_unknown(text, numeric, numeric, numeric, text, text, text, numeric);

create or replace function public.log_buy_trade_day_unknown(
  p_symbol text,
  p_notional numeric,
  p_quantity_delta numeric,
  p_fill_price numeric,
  p_source text default 'form',
  p_raw_text text default null,
  p_currency text default null,
  p_fee numeric default 0
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_saved jsonb;
  v_log record;
begin
  v_saved := public.log_buy_trade(
    p_symbol => p_symbol, p_notional => p_notional, p_quantity_delta => p_quantity_delta, p_fill_price => p_fill_price,
    p_source => p_source, p_raw_text => p_raw_text, p_currency => p_currency, p_fee => p_fee
  );

  -- A holding that had a day before this buy keeps it. With none before, any day on it now is the one just filled in.
  update public.user_trade_logs
    set traded_on = null,
        after_purchase_date = case when previous_purchase_date is null then null else after_purchase_date end
    where id = (v_saved->>'id')::uuid
      and user_id = v_user
    returning portfolio_position_id, previous_purchase_date into v_log;
  if not found then
    raise exception 'This trade could not be saved without a day, so it was not logged.';
  end if;

  if v_log.previous_purchase_date is null then
    update public.portfolio_positions
      set purchase_date = null
      where id = v_log.portfolio_position_id
        and user_id = v_user;
  end if;

  -- holdingHasDay: whether the holding still has a day of its own, so the app says what is true of it.
  return v_saved || jsonb_build_object('tradedOn', null, 'holdingHasDay', v_log.previous_purchase_date is not null);
end;
$$;

revoke all on function public.log_buy_trade_day_unknown(text, numeric, numeric, numeric, text, text, text, numeric) from public, anon;
grant execute on function public.log_buy_trade_day_unknown(text, numeric, numeric, numeric, text, text, text, numeric) to authenticated;
