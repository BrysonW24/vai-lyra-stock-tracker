/**
 * A made-up published read and the session facts under it, for the pictures of Updates as one read
 * (updates-one-read.shots.ts). Nothing here was ever published: the moves and scores are samples, chosen so the
 * page has every card to draw (more names down than up, a group that led lower, one new strong setup, one
 * that stayed strong and one that left). The session is the fixed day's last close (fixed-day.cjs).
 */
export const SESSION = '2026-12-23';
const CLOSE = `${SESSION}T21:00:00Z`;
const BEFORE = '2026-12-22T21:00:00Z';
const HASH = 'sample-facts';

/** symbol, the scan's group, the day's move in percent, the score at this close, the score the session before. */
const NAMES = [
  ['NVDA', 'ai_infrastructure', 1.8, 72, 68], ['AVGO', 'ai_infrastructure', 2.4, 57, 78], ['TSM', 'ai_infrastructure', 1.6, 61, 60], ['PLTR', 'ai_infrastructure', -0.6, 44, 47],
  ['AMD', 'semiconductor', 4.1, 70, 61], ['SWKS', 'semiconductor', 3.2, 66, 58], ['ENTG', 'semiconductor', 2.9, 52, 50], ['TER', 'semiconductor', 1.1, 49, 51],
  ['ADBE', 'software', -0.9, 55, 57], ['IBM', 'software', -0.4, 41, 40], ['ADSK', 'software', -1.6, 38, 44], ['HUBS', 'software', -2.2, 35, 42],
  ['SNOW', 'cloud_data', -5.1, 31, 46], ['DDOG', 'cloud_data', -4.4, 36, 49], ['NET', 'cloud_data', -3.8, 40, 48], ['NTAP', 'cloud_data', -3.1, 43, 45],
  ['PANW', 'cybersecurity', -1.2, 50, 52], ['CRWD', 'cybersecurity', -2.6, 46, 53], ['OKTA', 'cybersecurity', -3.1, 39, 47], ['AKAM', 'cybersecurity', 0, 48, 48],
  ['AAPL', 'mega_cap_platform', 1.9, 84, 66], ['MSFT', 'mega_cap_platform', 0.6, 83, 80], ['AMZN', 'mega_cap_platform', -0.3, 58, 59],
];
const STRONG_AT = 75;
const status = (score) => (score >= STRONG_AT ? 'strong_setup' : 'watchlist');

const rows = NAMES.map(([symbol, category, move, score, scoreBefore]) => ({
  symbol,
  category,
  stock_signals: [
    { candle_time: CLOSE, signal_score: score, signal_status: status(score), volume_ratio: 1.2 },
    { candle_time: BEFORE, signal_score: scoreBefore, signal_status: status(scoreBefore), volume_ratio: 1 },
  ],
  stock_candles: [
    { candle_time: CLOSE, close: Math.round(100 * (1 + move / 100) * 100) / 100 },
    { candle_time: BEFORE, close: 100 },
  ],
}));

const facts = { session: SESSION, listed: NAMES.length, rows, hash: HASH, computedAt: `${SESSION}T22:01:00Z` };

const read = {
  kind: 'market_read',
  session: SESSION,
  factsHash: HASH,
  publishedAt: `${SESSION}T22:03:00Z`,
  figures: [{ title: 'The close', lines: ['9 closed higher, 13 lower, 1 flat.'] }],
  prose: 'More names fell than rose. Cloud and data fell the most as a group, down 4.1% on average. One name became a strong setup and one left.',
  proseNote: null,
  writer: null,
};

/** What the made-up store holds when it starts, under the keys the app reads (src/lib/updates/store.ts). */
export function updatesStore() {
  const key = (name) => `lyra:updates:${name}`;
  return new Map([
    [key('latest-read'), SESSION],
    [key(`read:${SESSION}`), JSON.stringify(read)],
    [key(`facts:${SESSION}`), JSON.stringify(facts)],
  ]);
}
