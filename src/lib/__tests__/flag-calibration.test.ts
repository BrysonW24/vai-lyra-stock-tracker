import { describe, expect, it } from 'vitest';
import { againstWords, beatWords, differenceRange, flagCalibration, flagsBehindBands, likelyRange, orderWords, paidWords, type FlagRow } from '../flag-calibration';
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
    expect(orderWords(got)).toBe('No clear difference between the bands yet.');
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

  it('says there is no clear difference when a hair either way separates the top band from the bottom one', () => {
    // The two cases put to Lyra-comms on 24 Dec 2026: the old rule called the first one proven and the second "did not help".
    expect(read([...some(92, 34, 40, 6), ...some(77, 33, 40, 6)])).toMatchObject({ order: 'no_clear_difference', proven: false });
    expect(said([...some(92, 19, 29), ...some(87, 26, 38), ...some(82, 40, 68), ...some(77, 48, 88)])).toBe('No clear difference between the bands yet.');
    expect(said([...some(87, 10, 20), ...some(77, 20, 40)])).toBe('No clear difference between the bands yet.');
  });

  it('says a clear gap plainly, whichever way it falls', () => {
    expect(said([...some(92, 32, 40), ...some(77, 40, 88)])).toBe('Stronger flags paid more often, not proven yet.');
    expect(said([...some(92, 12, 40), ...some(77, 55, 88)])).toBe('Stronger flags paid less often.');
    // The likely ranges of 60 of 100 and 45 of 100 overlap (50 to 69, 36 to 55). The difference is still clear.
    expect(likelyRange(60, 100).from).toBeLessThan(likelyRange(45, 100).to);
    expect(said([...some(92, 60, 100), ...some(77, 45, 100)])).toBe('Stronger flags paid more often, not proven yet.');
    expect(said([...some(92, 45, 100), ...some(77, 60, 100)])).toBe('Stronger flags paid less often.');
  });

  it('judges the top band against the bottom one, not the bands between', () => {
    expect(said([...some(92, 32, 40), ...some(87, 5, 40), ...some(77, 40, 88)])).toBe('Stronger flags paid more often, not proven yet.');
  });

  it('is not proven when a band between paid less often than the one below it, however clear the top and bottom are', () => {
    // lyra-reader-1's case, 25 Dec 2026: enough stretches, and the top band clear of the average name.
    const [top, bottom] = [some(92, 34, 40, 6), some(77, 20, 60, 6)];
    expect(read([...top, ...some(87, 5, 40, 6), ...bottom])).toMatchObject({ order: 'stronger_paid_more', proven: false });
    expect(said([...top, ...some(87, 5, 40, 6), ...bottom])).toBe('Stronger flags paid more often, not proven yet.');
    // Level with the band below is not above it, and level with the band above is not below it.
    expect(read([...top, ...some(87, 20, 60, 6), ...bottom]).proven).toBe(false);
    expect(read([...top, ...some(87, 34, 40, 6), ...bottom]).proven).toBe(false);
    // Each band above the next: the same top and bottom are proven.
    expect(read([...top, ...some(87, 24, 40, 6), ...bottom]).proven).toBe(true);
  });

  it('never calls it from one flag in either band, whichever way that flag went', () => {
    for (const paid of [0, 1]) {
      // One flag alone would put the range clear of nought in some of these.
      for (const others of [0, 6, 34, 40]) {
        expect(said([...some(92, paid, 1), ...some(77, others, 40)])).toBe('No clear difference between the bands yet.');
        expect(said([...some(92, others, 40), ...some(77, paid, 1)])).toBe('No clear difference between the bands yet.');
      }
    }
    expect(differenceRange({ paid: 34, measured: 40 }, { paid: 0, measured: 1 }).from).toBeGreaterThan(0);
  });

  it('passes over a band with nothing measured: the next one with results stands as the top or the bottom', () => {
    const [high, low] = [some(87, 32, 40), some(77, 40, 88)];
    expect(said([flag(92, null, { day: 350 }), ...high, ...low])).toBe('Stronger flags paid more often, not proven yet.');
    expect(said([...high, ...low, flag(72, null, { day: 350, signal_status: 'strong_setup' })])).toBe('Stronger flags paid more often, not proven yet.');
  });

  it('does not call it either way from a few flags in all, or from one band', () => {
    expect(said([...some(87, 0, 1), ...some(77, 1, 2)])).toBe('Too few flags to say whether a higher score helps.');
    expect(said([...some(82, 9, 9), ...some(77, 0, 10)])).toBe('Too few flags to say whether a higher score helps.');
    expect(said(some(77, 30, 60))).toBe('Too few flags to say whether a higher score helps.');
  });

  // The next two are lyra-reader-1's cases on #1847, 24 Dec 2026.
  it('is not proven when too few of the top band carry the average name', () => {
    const base = some(77, 20, 60, 6);
    const compared = (count: number) => [...some(92, 40, 40, 6).map((row, i) => (i < count ? row : { ...row, scan_return_20d: null })), ...base];
    expect(read(compared(6)).bands[0]!.againstAverage).toMatchObject({ measured: 6, beat: 6 });
    expect(read(compared(6)).proven).toBe(false);
    expect(read(compared(19)).proven).toBe(false);
    expect(read(compared(20)).proven).toBe(true);
  });

  it('is not proven against a lower band that holds a handful', () => {
    expect(read([...some(92, 34, 40, 6), ...some(77, 0, 1)]).proven).toBe(false);
    expect(read([...some(92, 34, 40, 6), ...some(77, 9, 19, 6)])).toMatchObject({ order: 'stronger_paid_more', proven: false });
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

  it('gives the range of a difference as Newcombe published it', () => {
    const rounded = (a: [number, number], b: [number, number]) => {
      const { from, to } = differenceRange({ paid: a[0], measured: a[1] }, { paid: b[0], measured: b[1] });
      return [Number((from / 100).toFixed(4)), Number((to / 100).toFixed(4))];
    };
    expect(rounded([56, 70], [48, 80])).toEqual([0.0524, 0.3339]);
    expect(rounded([5, 56], [0, 29])).toEqual([-0.0381, 0.1926]);
    // The other way round, the same range changes sign.
    expect(rounded([48, 80], [56, 70])).toEqual([-0.3339, -0.0524]);
  });

  it('keeps a range inside 0 to 100 and never makes one win a certainty', () => {
    expect(likelyRange(1, 1)).toEqual({ from: 21, to: 100 });
    expect(likelyRange(0, 1)).toEqual({ from: 0, to: 79 });
    expect(likelyRange(50, 100)).toEqual({ from: 40, to: 60 });
  });
});

describe('against the average name, as the chart draws it', () => {
  /** `beat` flags ahead of the average and the rest behind it, whatever they paid. The average rose 10%, so a flag up 5% paid and still lost to it. */
  const flags = (score: number, beat: number, of: number, stretches = 6) =>
    Array.from({ length: of }, (_, i) => flag(score, i < beat ? 14 : 5, { day: (i % stretches) * 28, scan_return_20d: 10 }));
  const words = (rows: FlagRow[], passed = true) => againstWords(read(rows), passed);

  it('follows the counts it draws, not how many paid', () => {
    const rows = [...flags(92, 70, 80), ...flags(77, 20, 80)];
    // Every flag paid, so the older sentence sees no difference at all.
    expect(orderWords(read(rows))).toBe('No clear difference between the bands yet.');
    expect(read(rows).against!.order).toBe('stronger_paid_more');
  });

  it('never calls a lead proven while the score has not passed its market test', () => {
    const rows = [...flags(92, 70, 80), ...flags(77, 20, 80)];
    expect(words(rows, false)).toBe('Stronger flags beat the average more often, not proven yet.');
    const proven = { against: read(rows).against, proven: true };
    expect(againstWords(proven, true)).toBe('Stronger flags beat the average more often.');
    expect(againstWords(proven, false)).toBe('Stronger flags beat the average more often, not proven yet.');
  });

  /** The average fell 10%. `beat` flags did `best` and the rest fell 14%. */
  const falling = (score: number, beat: number, of: number, best = -4) =>
    Array.from({ length: of }, (_, i) => flag(score, i < beat ? best : -14, { day: (i % 6) * 28, scan_return_20d: -10 }));

  it('never says flags paid when every band lost, and says how much the strongest lost', () => {
    const lost = read([...falling(92, 72, 80), ...falling(77, 20, 80)]);
    expect(lost.strong.paid).toBe(0);
    // Seventy-two at -4 and eight at -14 is -5, and 0.3 in costs.
    expect(lost.against!.topReturn).toBeCloseTo(-5.3);
    expect(againstWords(lost, false)).toBe('Stronger flags beat the average more often, not proven yet, but still lost 5.3% on average.');
    expect(againstWords({ against: lost.against, proven: true }, true)).toBe('Stronger flags beat the average more often, but still lost 5.3% on average.');
  });

  it('says nothing of a loss when the strongest flags made money, or lost less than it can show', () => {
    expect(words([...falling(92, 70, 80, 6), ...falling(77, 20, 80)], false)).toBe('Stronger flags beat the average more often, not proven yet.');
    const nearly = { against: { ...read([...flags(92, 70, 80), ...flags(77, 20, 80)]).against!, topReturn: -0.04 }, proven: true };
    expect(againstWords(nearly, true)).toBe('Stronger flags beat the average more often.');
  });

  it('has no comparison to word when the average is missing', () => {
    const missing = read([...flags(92, 70, 80), ...flags(77, 20, 80)].map((row) => ({ ...row, scan_return_20d: null })));
    expect(missing.strong.measured).toBe(160);
    expect(missing.strong.againstAverage).toBeNull();
    expect(missing.against).toMatchObject({ order: 'cannot_tell', topReturn: null, ahead: null, behind: null });
  });

  it('says less often, level, unclear and too few, each only when the counts do', () => {
    expect(words([...flags(92, 20, 80), ...flags(77, 60, 80)])).toBe('Stronger flags beat the average less often.');
    expect(words([...flags(92, 200, 400), ...flags(82, 201, 400), ...flags(77, 199, 400)])).toBe('A higher score has not helped.');
    // Production on 25 December 2026.
    expect(words([...flags(92, 46, 96), ...flags(87, 37, 95), ...flags(82, 47, 112), ...flags(77, 126, 254)])).toBe('No clear difference between the bands yet.');
    expect(words([...flags(92, 1, 1), ...flags(77, 1, 2)])).toBe('Too few to compare the bands.');
  });

  it('needs every band to rise, and leaves a band too small to draw out of the comparison', () => {
    expect(words([...flags(92, 60, 80), ...flags(82, 10, 80), ...flags(77, 30, 80)], false)).toBe('No clear difference between the bands yet.');
    // Nineteen flags are one short of a bar, however far ahead they are.
    expect(words([...flags(92, 19, 19), ...flags(77, 10, 80)])).toBe('Too few to compare the bands.');
  });

  it('gives the middle gap after costs on each side, and none from too few', () => {
    const { ahead, behind } = read([...flags(92, 30, 60), ...flags(77, 12, 24)]).against!;
    expect(ahead!.n).toBe(42);
    expect(ahead!.points).toBeCloseTo(3.7);
    expect(behind!.points).toBeCloseTo(-5.3);
    expect(read(flags(92, 5, 60)).against!.ahead).toBeNull();
  });

  it('lists the flags behind each bar, as many as the bar counts, newest first', () => {
    const rows = [...flags(92, 3, 7), ...flags(77, 5, 30), ...flags(66, 5, 30), flag(91, 6, { scan_return_20d: null }), flag(91, null)];
    const behind = flagsBehindBands(rows);
    for (const band of read(rows).bands) {
      expect(behind[band.label]).toHaveLength(band.againstAverage!.measured);
      expect(behind[band.label].filter((row) => row.returnPct - 0.3 > row.averagePct)).toHaveLength(band.againstAverage!.beat);
    }
    expect(Object.keys(behind).sort()).toEqual(['75 to 79', '90 and over']);
    const days = behind['75 to 79'].map(({ day }) => day);
    expect(days).toEqual([...days].sort().reverse());
    expect(behind['90 and over'][0]).toEqual({ symbol: expect.any(String), day: '2026-05-25', price: null, returnPct: 5, averagePct: 10 });
  });
});
