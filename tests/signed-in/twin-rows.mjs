const READER = '00000000-0000-4000-8000-0000000b01de';
const DAY = 86_400_000;
/** Fourteen buys in dollars: a cautious reader with a 10% cap on $5,000 whose average is over it. */
const BUYS = [
  ['NVDA', 1200, 'crowded'], ['AMD', 1050, 'scaling'], ['PLTR', 980, 'crowded'], ['SHOP', 900, 'scaling'], ['CRWD', 840, null], ['SNOW', 760, 'funded'], ['NET', 700, null],
  ['DDOG', 640, null], ['MDB', 600, 'scaling'], ['UBER', 560, null], ['NFLX', 480, null], ['ROKU', 420, null], ['TWLO', 380, null], ['PATH', 300, 'funded'],
];

/** How you trade, for the pictures: made-up practice trades that run bolder than what this reader said. No rows where the sample has no such reader. */
export function twinRows(now, users) {
  if (!users.some((user) => user.id === READER)) return {};
  const at = (days) => new Date(now - days * DAY).toISOString();
  return {
    operator_profiles: [{ user_id: READER, risk_comfort: 'conservative', max_position_size_pct: 10, cash_available: 5000 }],
    paper_accounts: [{ id: '80000000-0000-4000-8000-0000000b01de', user_id: READER, name: 'Practice account', starting_cash: 5000, current_cash: 5000, currency: 'USD', created_at: at(200) }],
    paper_trades: BUYS.map(([symbol, size, stage], i) => ({
      id: `90000000-0000-4000-8000-0000000b01${String(i).padStart(2, '0')}`, user_id: READER, paper_account_id: '80000000-0000-4000-8000-0000000b01de', symbol,
      entry_time: at(4 + i * 6), exit_time: at(2 + i * 6), entry_price: size / 10, exit_price: size / 10, quantity: 10, realised_pnl: 0,
      signal_snapshot: { kinds: ['momentum'], ...(stage ? { stage } : {}) },
    })),
  };
}
