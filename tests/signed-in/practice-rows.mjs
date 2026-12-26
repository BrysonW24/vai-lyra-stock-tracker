/**
 * Made-up past setups for Practice, for the stand-in database. Two companies that do not exist, each with a strong setup
 * 60 days before the run: closes that rise, fall and turn, then the 20 trading days that followed. One reader has them,
 * so no other screen's pictures change.
 */
const ONLY = '00000000-0000-4000-8000-0000000fa11d';
/** The first costs over US$1,000, the longest price the chart's scale and its words hold; the second is under US$100, so it shows cents. */
/** 140 stored closes stand for 20 trading days, spread over the 28 days those take. */
const STEP_MS = (28 * 86_400_000) / 140;
const NAMES = [
  { symbol: 'HLBN', company: 'Halden Bio', score: 78, start: 1240, drift: 0.09 },
  { symbol: 'NWRB', company: 'Northwind Robotics', score: 81, start: 42, drift: -0.05 },
];

/** Up for 70 closes, down for 100, then a small turn. */
const shape = (at) => 1 + (at < 70 ? at * 0.004 : at < 170 ? 0.28 - (at - 70) * 0.0045 : -0.17 + (at - 170) * 0.006) + Math.sin(at * 1.7) * 0.006;

export function practiceRows(now) {
  const signal = now - 60 * 86_400_000;
  const signal_outcomes = [];
  const stock_candles = [];
  for (const { symbol, score, start, drift } of NAMES) {
    const candle = (at, close) => ({ only_for: ONLY, symbol, timeframe: '1h', candle_time: new Date(signal + at * STEP_MS).toISOString(), close: Number(close.toFixed(2)), source: 'yfinance' });
    const before = Array.from({ length: 180 }, (_, at) => candle(at - 179, start * shape(at)));
    const entry = before[179].close;
    const after = Array.from({ length: 160 }, (_, at) => candle(at + 1, entry * (1 + ((at + 1) / 140) * drift + Math.sin(at / 9) * 0.02)));
    const moved = (at) => Number(((after[at].close / entry - 1) * 100).toFixed(2));
    stock_candles.push(...before, ...after);
    signal_outcomes.push({
      only_for: ONLY, symbol, signal_status: 'strong_setup', signal_candle_time: before[179].candle_time, signal_score: score,
      return_1d: moved(6), return_5d: moved(34), return_20d: moved(139),
    });
  }
  const stock_tickers = NAMES.map(({ symbol, company }) => ({ only_for: ONLY, symbol, company_name: company, name: company, is_active: false }));
  return { signal_outcomes, stock_candles, stock_tickers };
}
