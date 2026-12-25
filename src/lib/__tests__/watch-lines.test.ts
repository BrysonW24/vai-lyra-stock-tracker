/** The 30-day lines behind Home's Ones to watch: which names are read, in one call, and that a failure never holds the card back. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData, SignalRow, WatchlistRow } from '@/types/scanner';

const read = vi.hoisted(() => vi.fn());
vi.mock('@/lib/live-signals', () => ({ recentCloses: read }));
import { readScanLines, readWatchLines, WATCH_LINE_DAYS, WATCH_LINES_READ } from '@/lib/watch-lines';

const NOW = Date.parse('2026-12-23T21:30:00Z');
const CLOSES = [{ day: '2026-12-22', close: 10 }, { day: '2026-12-23', close: 11 }];
/** A strong setup with one reason: volume at twice its usual. Far from its low and under its 50-day line, so neither is a reason. */
const one = (symbol: string, score: number, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...demoDashboardData.signals[0]!, symbol, score, status: 'strong_setup', sample: false, scoredOn: 'daily', volumeRatio: 2, distanceFromLow: 30, priceVsSma50: -4, ...extra,
});
const account = (signals: SignalRow[], watched: string[] = [], extra: Partial<DashboardData> = {}): DashboardData =>
  ({ ...demoDashboardData, mode: 'supabase', signals, watchlist: watched.map((symbol): WatchlistRow => ({ ...demoDashboardData.watchlist[0]!, symbol })), ...extra }) as DashboardData;

describe('readWatchLines', () => {
  beforeEach(() => read.mockReset().mockResolvedValue(CLOSES));

  it('reads 30 days for each one to watch, and nothing for a name the card would not list', async () => {
    const lines = await readWatchLines(account([one('AAA', 90), one('HAVE', 95), one('PLAIN', 99, { volumeRatio: 1 }), one('WEAK', 40, { status: 'no_signal' })], ['HAVE']), NOW);
    expect(read.mock.calls).toEqual([['AAA', WATCH_LINE_DAYS, NOW]]);
    expect(lines).toEqual({ AAA: CLOSES });
  });

  it('reads nothing for a name the reader holds: the card leaves those out as it does a watched name', async () => {
    const held = [{ ...demoDashboardData.portfolio[0]!, symbol: 'HELD' }];
    await readWatchLines(account([one('AAA', 90), one('HELD', 95)], [], { portfolio: held }), NOW);
    expect(read.mock.calls.map(([symbol]) => symbol)).toEqual(['AAA']);
  });

  it('reads the names of a visitor with nothing held or watched, as Production returns them', async () => {
    await readWatchLines(account([one('AAA', 90), one('BBB', 80)], [], { portfolio: [] }), NOW);
    expect(read.mock.calls.map(([symbol]) => symbol)).toEqual(['AAA', 'BBB']);
  });

  it('reads the first names in the order the card lists them, and no more than it needs', async () => {
    await readWatchLines(account(Array.from({ length: 20 }, (_, index) => one(`S${index}`, 60 + index))), NOW);
    expect(read).toHaveBeenCalledTimes(WATCH_LINES_READ);
    expect(read.mock.calls[0]?.[0]).toBe('S19');
  });

  it('leaves out a name that could not be read, and keeps the others', async () => {
    read.mockImplementation(async (symbol: string) => {
      if (symbol === 'BAD') throw new Error('no answer');
      return symbol === 'NONE' ? null : CLOSES;
    });
    expect(await readWatchLines(account([one('BAD', 95), one('NONE', 93), one('GOOD', 90)]), NOW)).toEqual({ GOOD: CLOSES });
  });

  it('asks for nothing when the dashboard itself could not be read', async () => {
    expect(await readWatchLines(account([one('AAA', 90)], [], { unavailable: true }), NOW)).toEqual({});
    expect(read).not.toHaveBeenCalled();
  });

  it('with no account it takes no notice of a watchlist, which is on the reader’s device', async () => {
    await readWatchLines(account([one('AAA', 90, { scoredOn: undefined })], ['AAA'], { mode: 'solo' }), NOW);
    expect(read.mock.calls.map(([symbol]) => symbol)).toEqual(['AAA']);
  });
});

describe('readScanLines', () => {
  beforeEach(() => read.mockReset().mockResolvedValue(CLOSES));

  it('reads every name with a score, twelve at a time, and gives the closes with the day of the last one', async () => {
    let now = 0;
    let most = 0;
    read.mockImplementation(async () => {
      most = Math.max(most, ++now);
      await Promise.resolve();
      now--;
      return CLOSES;
    });
    const lines = await readScanLines(account(Array.from({ length: 30 }, (_, index) => one(`S${index}`, 50))), NOW);
    expect(Object.keys(lines)).toHaveLength(30);
    expect(lines.S29).toEqual({ closes: [10, 11], to: CLOSES.at(-1)!.day });
    expect(most).toBe(12);
  });

  it('ends a line on its last day with a close, not on a day the source has not sent yet', async () => {
    read.mockResolvedValue([{ day: '2026-12-21', close: 10 }, { day: '2026-12-22', close: 11 }, { day: '2026-12-23', close: null }]);
    expect((await readScanLines(account([one('AAA', 90)]), NOW)).AAA).toEqual({ closes: [10, 11, null], to: '2026-12-22' });
  });

  it('leaves out a sample row and a name that could not be read', async () => {
    read.mockImplementation(async (symbol: string) => {
      if (symbol === 'BAD') throw new Error('no answer');
      return CLOSES;
    });
    expect(Object.keys(await readScanLines(account([one('BAD', 95), one('EXAMPLE', 93, { sample: true }), one('GOOD', 90)]), NOW))).toEqual(['GOOD']);
  });

  it('asks for nothing when the dashboard itself could not be read', async () => {
    expect(await readScanLines(account([one('AAA', 90)], [], { unavailable: true }), NOW)).toEqual({});
    expect(read).not.toHaveBeenCalled();
  });
});
