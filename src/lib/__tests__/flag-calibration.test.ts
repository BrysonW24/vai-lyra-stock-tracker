import { describe, expect, it } from 'vitest';
import { beatWords, flagCalibration, likelyRange, orderWords, paidWords, type FlagRow } from '../flag-calibration';
import { testScore } from '../score-test';

const NOW = new Date('2026-12-24T12:00:00Z');
const START = Date.UTC(2026, 0, 5, 14, 30);
const DAY = 86_400_000;

let made = 0;
/** One row as Production stores it: hourly candle, +00:00 time, nulls where nothing is measured. Names are made up. */
const flag = (score: number, return20d: number | null, more: Partial<FlagRow> & { day?: number } = {}): FlagRow => {
  const { day = 0, ...rest } = more;
  return {
    symbol: `N${made++}`,
    signal_status: score >= 75 ? 'strong_setup' : 'watchlist_setup',
    signal_score: score,
    signal_candle_time: new Date(START + day * DAY).toISOString().replace('.000Z', '+00:00'),
    return_1d: 0.4, return_5d: 1.1, return_20d: return20d, return_60d: null,
    scan_return_20d: return20d === null ? null : 1, index_return_20d: return20d === null ? null : 1.2,
    ...rest,
  };
};
/** `paid` flags up 5% and the rest down 4%, spread over `stretches` four-week stretches. */
const some = (score: number, paid: number, of: number, stretches = 1): FlagRow[] =>
  Array.from({ length: of }, (_, i) => flag(score, i < paid ? 5 : -4, { day: (i % stretches) * 28 }));
const read = (rows: FlagRow[]) => flagCalibration(rows, NOW)!;
const counts = (rows: FlagRow[]) => read(rows).bands.map(({ label, paid, measured }) => [label, paid, measured]);

/** The figures in the approved drawing (chart-calibration-v3.html). */
const drawn = () => [...some(92, 12, 18), ...some(87, 23, 38), ...some(82, 40, 68), ...some(77, 48, 88), ...some(66, 171, 330)];

describe('flagCalibration', () => {
  it('gives the drawing its figures: every band, the total, forming, and the likely ranges', () => {
    const got = read(drawn());
    expect(got.bands.map(({ label, paid, measured }) => [label, paid, measured])).toEqual([['90 and over', 12, 18], ['85 to 89', 23, 38], ['80 to 84', 40, 68], ['75 to 79', 48, 88]]);
    expect(got.strong).toMatchObject({ paid: 123, measured: 212 });
    expect(got.forming).toMatchObject({ label: '60 to 74', paid: 171, measured: 330 });
    expect(got.bands.map((band) => band.likely)).toEqual([{ from: 44, to: 84 }, { from: 45, to: 74 }, { from: 47, to: 70 }, { from: 44, to: 65 }]);
    expect(orderWords(got)).toBe('Stronger flags paid more often, not proven yet.');
  });

  it('puts each score in its band, decimals and edges included, and drops no Strong flag', () => {
    const rows = [100, 90, 89.9, 85, 84.5, 80, 79.99, 75].map((score) => flag(score, 5));
    // Flagged Strong under an older, lower cut-off.
    rows.push(flag(72, 5, { signal_status: 'strong_setup' }));
    expect(counts(rows)).toEqual([['90 and over', 2, 2], ['85 to 89', 2, 2], ['80 to 84', 2, 2], ['75 to 79', 2, 2], ['Under 75', 1, 1]]);
    expect(read(rows).strong.measured).toBe(9);
  });

  it('counts a stock once in a four-week stretch, at the score it was first flagged with, as the verdict does', () => {
    const rows = [
      flag(76, 5, { symbol: 'SAME' }),
      flag(91, -4, { symbol: 'SAME', day: 3 }),
      flag(88, -4, { symbol: 'SAME', day: 30 }),
      flag(81, 5),
    ];
    expect(counts(rows)).toEqual([['85 to 89', 0, 1], ['80 to 84', 1, 1], ['75 to 79', 1, 1]]);
    // Any order in: the read is newest first.
    expect(counts([...rows].reverse())).toEqual(counts(rows));
    const verdict = testScore(rows).bands.find((band) => band.signalStatus === 'strong_setup')!;
    expect(read(rows).strong.flags).toBe(verdict.setups);
  });

  it('calls a flag paid only above the 0.3% it costs to trade', () => {
    expect(counts([flag(80, 0.3), flag(80, 0.31), flag(80, 0), flag(80, -1)])).toEqual([['80 to 84', 1, 4]]);
  });

  it('shows a handful as a handful: the count stands, marked few, with its range', () => {
    const got = read([...some(82, 1, 1), ...some(77, 1, 2)]);
    expect(got.strong).toMatchObject({ paid: 2, measured: 3, few: true });
    expect(got.bands.every((band) => band.few && band.likely)).toBe(true);
    expect(got.proven).toBe(false);
    expect(read(some(77, 10, 20)).strong.few).toBe(false);
    expect(read(some(77, 10, 19)).strong.few).toBe(true);
  });

  it('keeps a flag that is waiting apart from one that has no price to measure by', () => {
    const today = (NOW.getTime() - START) / DAY;
    const got = read([flag(80, 5), flag(80, null, { day: Math.floor(today) - 10 }), flag(80, null, { day: 1 })]);
    expect(got.strong).toMatchObject({ flags: 3, measured: 1, waiting: 1 });
  });

  it('keeps a band whose flags are all waiting, with nothing measured and no range', () => {
    const got = read([flag(92, null, { day: 350 }), flag(80, 5)]);
    expect(got.bands[0]).toMatchObject({ label: '90 and over', flags: 1, measured: 0, paid: 0, waiting: 1, likely: null, againstAverage: null });
    expect(got.order).toBe('cannot_tell');
  });

  it('compares each flag with the average name over its own days, after costs', () => {
    const got = read([
      flag(80, 1.3, { scan_return_20d: 1 }), // level once the cost is off: not better
      flag(80, 1.4, { scan_return_20d: 1 }),
      flag(80, -2, { scan_return_20d: -5 }), // lost money, still better than the average name
      flag(80, 9, { scan_return_20d: null }), // no average for its days: compared with nothing
    ]);
    expect(got.strong.againstAverage).toMatchObject({ measured: 3, beat: 2 });
    expect(got.strong).toMatchObject({ measured: 4, paid: 3 });
  });

  it('still counts what paid when no average name is stored', () => {
    const { scan_return_20d: _none, ...older } = flag(80, 5);
    expect(read([older]).strong).toMatchObject({ paid: 1, measured: 1, againstAverage: null });
  });

  it('leaves out a row with no score instead of failing the whole reply', () => {
    const unscored = { ...flag(80, 5), signal_score: undefined } as unknown as FlagRow;
    expect(flagCalibration([unscored], NOW)).toBeNull();
    expect(read([unscored, flag(80, 5)]).strong).toMatchObject({ flags: 1, paid: 1 });
  });

  it('gives the days the flags were raised, and nothing at all when there are none', () => {
    expect(read([flag(80, 5, { day: 40 }), flag(66, 5)])).toMatchObject({ days: 20, from: '2026-01-05', to: '2026-02-14' });
    expect(flagCalibration([], NOW)).toBeNull();
    expect(flagCalibration([flag(80, 5)], NOW, '2026-06-01')).toBeNull();
  });
});

describe('what the bands say together', () => {
  const said = (rows: FlagRow[]) => orderWords(read(rows));

  it('says a higher score did not help when any band fails to beat the one below, a tie included', () => {
    expect(said([...some(92, 8, 18), ...some(87, 19, 38), ...some(82, 34, 68), ...some(77, 43, 88)])).toBe('A higher score did not help.');
    expect(said([...some(87, 10, 20), ...some(77, 20, 40)])).toBe('A higher score did not help.');
  });

  it('does not call it either way from a few flags, or from one band', () => {
    expect(said([...some(87, 0, 1), ...some(77, 1, 2)])).toBe('Too few flags to say whether a higher score helps.');
    expect(said(some(77, 30, 60))).toBe('Too few flags to say whether a higher score helps.');
    // In order, but three flags in all.
    expect(said([...some(82, 1, 1), ...some(77, 1, 2)])).toBe('Too few flags to say whether a higher score helps.');
  });

  // The next three are lyra-reader-1's cases on #1847, 24 Dec 2026.
  it('does not let one flag in a small band turn the answer round', () => {
    const lower = [...some(87, 26, 38), ...some(82, 40, 68), ...some(77, 48, 88)];
    expect(said(lower)).toBe('Stronger flags paid more often, not proven yet.');
    expect(said([...lower, ...some(92, 0, 1)])).toBe('Too few flags to say whether a higher score helps.');
    // The order fails among the bands that have enough flags, whatever the small one did.
    expect(said([...some(92, 1, 1), ...some(87, 19, 38), ...some(82, 40, 68)])).toBe('A higher score did not help.');
  });

  it('is not proven when too few of the top band carry the average name', () => {
    const base = some(77, 20, 60, 6);
    const compared = (count: number) => [...some(92, 40, 40, 6).map((row, i) => (i < count ? row : { ...row, scan_return_20d: null })), ...base];
    expect(read(compared(6)).bands[0]!.againstAverage).toMatchObject({ measured: 6, beat: 6 });
    expect(read(compared(6)).proven).toBe(false);
    expect(read(compared(19)).proven).toBe(false);
    expect(read(compared(20)).proven).toBe(true);
  });

  it('is not proven against a lower band that holds a handful', () => {
    expect(read([...some(92, 34, 40, 6), ...some(77, 0, 1)])).toMatchObject({ order: 'stronger_paid_more', proven: false });
    expect(read([...some(92, 34, 40, 6), ...some(77, 9, 19, 6)]).proven).toBe(false);
    expect(read([...some(92, 34, 40, 6), ...some(77, 9, 20, 6)]).proven).toBe(true);
    // A lower band still waiting for its 20 days is not a handful of results.
    expect(read([...some(92, 34, 40, 6), ...some(82, 20, 40, 6), flag(77, null, { day: 350 })]).proven).toBe(true);
  });

  it('says proven only when the top band is clear of even against the average name, over six stretches', () => {
    const base = some(77, 20, 60, 6);
    expect(said([...some(92, 34, 40, 6), ...base])).toBe('Stronger flags paid more often, and the strongest beat the average name.');
    // The same count from five stretches: flags of the same weeks move together.
    expect(said([...some(92, 34, 40, 5), ...base])).toBe('Stronger flags paid more often, not proven yet.');
    // 24 of 40: the range still reaches even.
    expect(read([...some(92, 24, 40, 6), ...base]).bands[0]!.againstAverage!.likely.from).toBeLessThan(50);
    expect(said([...some(92, 24, 40, 6), ...base])).toBe('Stronger flags paid more often, not proven yet.');
    // Paid every time, but the average name did better every time.
    const beaten = some(92, 40, 40, 6).map((row) => ({ ...row, scan_return_20d: 6 }));
    expect(said([...beaten, ...base])).toBe('Stronger flags paid more often, not proven yet.');
    // Perfect, from fewer than 20.
    expect(said([...some(92, 19, 19, 6), ...base])).toBe('Stronger flags paid more often, not proven yet.');
  });
});

describe('the words and the range', () => {
  it('says the count in plain words, never a percentage', () => {
    expect(paidWords({ paid: 6, measured: 9 })).toBe('paid 6 of the 9 times');
    expect(paidWords({ paid: 0, measured: 4 })).toBe('paid 0 of the 4 times');
    expect(paidWords({ paid: 1, measured: 1 })).toBe('paid the one time');
    expect(paidWords({ paid: 0, measured: 1 })).toBe('did not pay the one time');
    expect(paidWords({ paid: 0, measured: 0 })).toBe('no flag is 20 trading days old yet');
  });

  it('says how often the average name was beaten the same way, and nothing when it is not stored', () => {
    const words = (beat: number, measured: number) => beatWords({ againstAverage: { beat, measured, likely: likelyRange(beat, measured) } });
    expect(words(5, 9)).toBe('beat the average name 5 of the 9 times');
    expect(words(1, 1)).toBe('beat the average name the one time');
    expect(words(0, 1)).toBe('did not beat the average name the one time');
    expect(beatWords({ againstAverage: null })).toBeNull();
  });

  it('gives both counts in words for every band, however small', () => {
    const got = read([flag(92, 5), ...some(82, 1, 3), ...some(77, 48, 88)]);
    expect(got.bands.map((band) => [paidWords(band), beatWords(band)])).toEqual([
      ['paid the one time', 'beat the average name the one time'],
      ['paid 1 of the 3 times', 'beat the average name 1 of the 3 times'],
      ['paid 48 of the 88 times', 'beat the average name 48 of the 88 times'],
    ]);
  });

  it('keeps a range inside 0 to 100 and never makes one win a certainty', () => {
    expect(likelyRange(1, 1)).toEqual({ from: 21, to: 100 });
    expect(likelyRange(0, 1)).toEqual({ from: 0, to: 79 });
    expect(likelyRange(50, 100)).toEqual({ from: 40, to: 60 });
  });
});
