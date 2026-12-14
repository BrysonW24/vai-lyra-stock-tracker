import { describe, expect, it } from 'vitest';
import type { SessionRow } from '@/lib/updates/facts';
import { sessionView } from '@/lib/updates/session-view';

const row = (symbol: string, category: string, close: number, now: [number, string], before: [number, string]): SessionRow => ({
  symbol,
  category,
  stock_signals: [now, before].map(([signal_score, signal_status]) => ({ candle_time: '', signal_score, signal_status, volume_ratio: null })),
  stock_candles: [close, 100].map((value) => ({ candle_time: '', close: value })),
});

const rows = [
  row('AAA', 'semiconductor', 110, [80, 'strong_setup'], [60, 'watchlist_setup']),
  row('BBB', 'semiconductor', 101, [90, 'strong_setup'], [85, 'strong_setup']),
  row('CCC', 'semiconductor', 100.01, [50, 'no_signal'], [76, 'watchlist_setup']),
  row('DDD', 'software', 92, [40, 'no_signal'], [78, 'strong_setup']),
];

describe('the figures Updates draws as rows', () => {
  it('counts the session by the flat band and takes the middle move', () => {
    const view = sessionView({ rows }, 'status');
    expect([view.up, view.down, view.flat, view.names]).toEqual([2, 1, 1, 4]);
    expect(view.middle).toBeCloseTo(0.505, 3);
    expect(view.rises.map((name) => name.symbol)).toEqual(['AAA', 'BBB']);
    expect(view.falls.map((name) => name.symbol)).toEqual(['DDD']);
  });

  it('averages only a group with three names or more', () => {
    expect(sessionView({ rows }, 'status').groups).toEqual([{ name: 'Semiconductors', mean: expect.closeTo(3.67, 2) }]);
  });

  it('says new and left the way the words above the rows do: by score for the published read, by status for Solo', () => {
    const published = sessionView({ rows }, 'score');
    expect(published.strong.map((name) => [name.symbol, name.isNew])).toEqual([['BBB', false], ['AAA', true]]);
    expect(published.left.map((name) => name.symbol)).toEqual(['CCC', 'DDD']);
    expect(sessionView({ rows }, 'status').left.map((name) => name.symbol)).toEqual(['DDD']);
  });
});
