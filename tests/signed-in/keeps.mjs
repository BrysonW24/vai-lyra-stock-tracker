/**
 * What the stand-in remembers when it is started to keep writes (KEEP_WRITES=1), for the loop test: a goal set on
 * one page and a pretend trade bought on another have to be there on the next page, as the real database has them.
 * The picture run does not use this, and keeps nothing.
 */
import { randomUUID } from 'node:crypto';

const table = (data, name) => (data.tables[name] ??= []);

/** The database functions the loop calls, each doing what its migration does to the rows the app reads back. */
const FUNCTIONS = {
  /** 132_account_goals.sql: the goal's figure, on the reader's own profile. */
  set_goal_figure(data, userId, { p_amount: amount }) {
    const mine = table(data, 'operator_profiles').find((row) => row.user_id === userId);
    if (mine) mine.goal_target_amount = amount;
    else table(data, 'operator_profiles').push({ user_id: userId, goal_target_amount: amount });
    return null;
  },
  /** 134_paper_trade_ideas.sql: the trade, the position, the order line and the idea together, and one order only once. */
  save_paper_fill(data, userId, sent, now) {
    const trades = table(data, 'paper_trades');
    const before = trades.find((row) => row.user_id === userId && row.source_order_id === sent.p_order_id);
    if (before) return [{ saved_trade_id: before.id, already_saved: true }];
    const mine = { user_id: userId, paper_account_id: sent.p_account_id, symbol: sent.p_symbol };
    const trade = { id: randomUUID(), ...mine, entry_time: now, entry_price: sent.p_fill_price, quantity: sent.p_quantity, fees: sent.p_fee, exit_time: null, exit_price: null, realised_pnl: null, source_order_id: sent.p_order_id };
    trades.push(trade);
    table(data, 'paper_positions').push({ ...mine, quantity: sent.p_quantity, average_price: Math.round(sent.p_fill_price * 100) / 100, opened_at: now });
    table(data, 'paper_orders').push({ id: randomUUID(), ...mine, side: 'buy', quantity: sent.p_quantity, status: 'filled', filled_at: now });
    if (sent.p_idea) {
      const { came_from, reason, stop_price, target_price } = sent.p_idea;
      const notYet = ['currency', 'entry_price', 'index_symbol', 'index_entry_price', 'index_exit_price', 'stop_reached_on', 'target_reached_on', 'levels_checked_to', 'return_5d', 'return_20d', 'return_60d', 'index_return_5d', 'index_return_20d', 'index_return_60d'];
      table(data, 'paper_trade_ideas').push({
        paper_trade_id: trade.id, user_id: userId, symbol: sent.p_symbol, bought_at: now, came_from, reason, stop_price, target_price,
        ...Object.fromEntries(notYet.map((column) => [column, null])),
        paper_trades: { entry_price: trade.entry_price, exit_time: null, exit_price: null },
      });
    }
    return [{ saved_trade_id: trade.id, already_saved: false }];
  },
};

/** Whether a call is one of the functions above. Any other is answered as the picture run answers it. */
export const knows = (name) => name in FUNCTIONS;

/** Run one, as the signed-in reader. Nobody signed in is refused, as the real functions refuse them. */
export function call(data, name, userId, sent, now) {
  return userId ? { status: 200, body: FUNCTIONS[name](data, userId, sent, now) } : { status: 403, body: { code: '28000', message: `${name}: not signed in` } };
}

/** An insert, or a change to the rows the request's filters choose. Answers the rows it wrote. */
export function write(data, name, method, sent, chosen) {
  if (method === 'POST') {
    const rows = (Array.isArray(sent) ? sent : [sent]).map((row) => ({ id: randomUUID(), ...row }));
    table(data, name).push(...rows);
    return rows;
  }
  if (method === 'PATCH') chosen.forEach((row) => Object.assign(row, sent));
  return method === 'PATCH' ? chosen : [];
}
