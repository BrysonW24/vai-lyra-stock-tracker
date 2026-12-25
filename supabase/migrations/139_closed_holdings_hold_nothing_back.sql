-- 139_closed_holdings_hold_nothing_back.sql
-- After an Undo in Trades, logging the same share again at the same price on the same day was refused with the
-- database's "duplicate key" words. Undo closes the holding and keeps its row, and uq_portfolio_positions_lot (007)
-- counts closed rows. So a wrong share count, undone and typed again, could not be saved. A holding removed on
-- Portfolio and added again was refused the same way.
--
-- This swaps that index for one with the same four columns that counts open holdings only (is_active). Nothing else:
-- no row, column, function, policy or grant is changed, and closed holdings stay exactly as they are.
--   * It cannot fail on the rows already there: the old index allows less than the new one does.
--   * Two open holdings with one name, day and price are still refused, whether added or brought back.
--   * Two real buys at one price on one day still make one holding with both buys in the log: log_buy_trade adds a
--     buy to the open holding and never makes a second row beside it.
--   * A row with is_active empty counts as closed, as every reader of this table already treats it.
--
-- APPLY ORDER: after the deploy that carries this file, because the same change teaches the broker-file import to pick
-- the open holding when a closed one has the same day and price. NOT APPLIED here: Lyra-comms applies it.
-- Idempotent. The new index is made before the old one goes, so open holdings are never without the rule.
-- To reverse: create unique index uq_portfolio_positions_lot on public.portfolio_positions(user_id, symbol,
-- purchase_date, average_buy_price); then drop index public.uq_portfolio_positions_open_lot. That works only until
-- someone logs a buy again after an undo: from then on two rows share the four values, and the old index is refused.

create unique index if not exists uq_portfolio_positions_open_lot
  on public.portfolio_positions(user_id, symbol, purchase_date, average_buy_price)
  where is_active;

drop index if exists public.uq_portfolio_positions_lot;
