/**
 * Which names are ones to watch, and the reasons under each (home-v3.html, 24 Dec 2026): each reason a fact the
 * scan row holds, said short for the chip and long for a line or a screen reader; none where its fact is not
 * true, was not read, or counts hours and not days. A name with no reason is not listed.
 */
import { describe, expect, it } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { onesToWatch, VOLUME_REASON_FROM, watchReasons } from '@/lib/watch-reasons';
import type { SignalRow } from '@/types/scanner';

const row = (extra: Partial<Parameters<typeof watchReasons>[0]> = {}) => ({
  volumeRatio: 1, distanceFromLow: 30, priceVsSma50: -4, scoredOn: 'daily' as const, scoredDay: '2026-12-23', priceFinal: true, sample: false, ...extra,
});
const chips = (extra: Partial<Parameters<typeof watchReasons>[0]>, solo = false) => watchReasons(row(extra), solo).map((reason) => reason.short);
const lines = (extra: Partial<Parameters<typeof watchReasons>[0]>, solo = false) => watchReasons(row(extra), solo).map((reason) => reason.long);

describe('watchReasons', () => {
  it('gives no reason for an ordinary day', () => {
    expect(watchReasons(row())).toEqual([]);
  });

  it('says volume against usual with its figure, from one and a half times', () => {
    expect(VOLUME_REASON_FROM).toBe(1.5);
    expect(chips({ volumeRatio: 2 })).toEqual(['Volume 2x usual']);
    expect(chips({ volumeRatio: 2.44 })).toEqual(['Volume 2.4x usual']);
    expect(chips({ volumeRatio: 1.5 })).toEqual(['Volume 1.5x usual']);
    expect(chips({ volumeRatio: 1.49 })).toEqual([]);
  });

  it('names the day of the volume while a session is open, because the price beside it is live', () => {
    const open = { volumeRatio: 3, priceFinal: false, scoredDay: '2026-12-23' };
    expect(chips(open)).toEqual(['Volume 3x usual on Wed']);
    expect(lines(open)).toEqual(['Volume on Wednesday 3 times its 20-day average']);
    // After the close the price and the volume are one day's, so it needs no day.
    expect(chips({ ...open, priceFinal: true })).toEqual(['Volume 3x usual']);
    // With no day to name, the reason is not given: the span could not be named.
    expect(chips({ ...open, scoredDay: null })).toEqual([]);
    expect(chips({ ...open, scoredDay: 'not a day' })).toEqual([]);
  });

  it('says near its 60-day low up to ten per cent above it, and never that it bounced', () => {
    expect(chips({ distanceFromLow: 4.2 })).toEqual(['Near its 60-day low']);
    expect(chips({ distanceFromLow: 10 })).toEqual(['Near its 60-day low']);
    expect(chips({ distanceFromLow: 10.1 })).toEqual([]);
    expect(chips({ distanceFromLow: -0.1 })).toEqual([]);
    // An open session changes nothing here: it says where the price was read to be, on one day.
    expect(chips({ distanceFromLow: 4.2, priceFinal: false })).toEqual(['Near its 60-day low']);
  });

  it('says above its 50-day line only when it is above it', () => {
    expect(chips({ priceVsSma50: 3.1 })).toEqual(['Above its 50-day line']);
    expect(chips({ priceVsSma50: 0 })).toEqual([]);
  });

  it('has a long form for each that names the span and the number the chip leaves out', () => {
    expect(lines({ volumeRatio: 3 })).toEqual(['Volume 3 times its 20-day average']);
    expect(lines({ distanceFromLow: 4.2 })).toEqual(['4% above its 60-day low']);
    expect(lines({ distanceFromLow: 0 })).toEqual(['At its 60-day low']);
    expect(lines({ priceVsSma50: 3.1 })).toEqual(['3% above its 50-day average']);
  });

  it('never rounds a real gap away to nought', () => {
    expect(lines({ distanceFromLow: 0.3 })).toEqual(['Less than 1% above its 60-day low']);
    expect(lines({ priceVsSma50: 0.2 })).toEqual(['Less than 1% above its 50-day average']);
  });

  it('gives none for a row kept from the hourly scan, whose every span counts hours', () => {
    const every = { volumeRatio: 3, distanceFromLow: 2, priceVsSma50: 1 };
    expect(chips({ ...every, scoredOn: undefined })).toEqual([]);
    expect(chips({ ...every, scoredOn: 'hourly' })).toEqual([]);
    // The no-account screen reads daily bars.
    expect(chips({ ...every, scoredOn: undefined }, true)).toHaveLength(3);
  });

  it('leaves out a figure that was not read, and never treats it as nought', () => {
    expect(chips({ volumeRatio: Number.NaN, distanceFromLow: Number.NaN, priceVsSma50: Number.NaN })).toEqual([]);
  });

  it('puts them in one order: volume, the low, then the 50-day line', () => {
    expect(chips({ volumeRatio: 3, distanceFromLow: 2, priceVsSma50: 1 })).toEqual(['Volume 3x usual', 'Near its 60-day low', 'Above its 50-day line']);
  });
});

describe('onesToWatch', () => {
  const base = demoDashboardData.signals[0]!;
  /** A strong setup with one reason: volume at twice its usual. */
  const strong = (symbol: string, extra: Partial<SignalRow> = {}): SignalRow => ({ ...base, ...row({ volumeRatio: 2 }), symbol, score: 90, status: 'strong_setup', ...extra });
  const symbols = (signals: SignalRow[], mine: string[] = [], solo = false) => onesToWatch(signals, mine, solo).ones.map((one) => one.signal.symbol);

  it('lists strong setups in the engine order, highest score first', () => {
    expect(symbols([strong('LOW', { score: 76 }), strong('TOP', { score: 95 }), strong('MID', { score: 84 }), strong('NOT', { status: 'watchlist_setup', score: 99 })])).toEqual(['TOP', 'MID', 'LOW']);
  });

  it('holds equal scores in one order: the newest day scored, then the symbol, and never when each was fetched', () => {
    const rows = [
      strong('CCC', { lastUpdated: '2026-12-23T21:09:00Z' }),
      strong('OLD', { scoredDay: '2026-12-22', lastUpdated: '2026-12-23T21:10:00Z' }),
      strong('AAA', { lastUpdated: '2026-12-23T21:01:00Z' }),
      strong('BBB', { lastUpdated: '2026-12-23T21:05:00Z' }),
    ];
    expect(symbols(rows)).toEqual(['AAA', 'BBB', 'CCC', 'OLD']);
    expect(symbols([...rows].reverse())).toEqual(['AAA', 'BBB', 'CCC', 'OLD']);
  });

  it('leaves out a name with no reason to show, however high it scores', () => {
    const found = onesToWatch([strong('WHY'), strong('NONE', { score: 99, volumeRatio: 1 })], []);
    expect(found.ones.map((one) => one.signal.symbol)).toEqual(['WHY']);
    expect(found.ones[0]?.reasons.map((reason) => reason.short)).toEqual(['Volume 2x usual']);
    // It was read: it has no reason, which is not the same as a reason nobody could read.
    expect(found.unread).toBe(0);
  });

  it('leaves out an example, a name with no score yet, and one the reader already has', () => {
    expect(symbols([strong('EX', { sample: true }), strong('NEW', { score: null }), strong('HAVE'), strong('YES')], ['HAVE'])).toEqual(['YES']);
  });

  it('counts apart the names whose reasons could not be read, because the row is the hourly scan', () => {
    const found = onesToWatch([strong('HOURLY', { scoredOn: undefined }), strong('DAILY')], []);
    expect(found.ones.map((one) => one.signal.symbol)).toEqual(['DAILY']);
    expect(found.unread).toBe(1);
    // With no account every row is read on daily bars, so none is unread.
    expect(onesToWatch([strong('SOLO', { scoredOn: undefined })], [], true)).toMatchObject({ unread: 0 });
    expect(symbols([strong('SOLO', { scoredOn: undefined })], [], true)).toEqual(['SOLO']);
  });
});
