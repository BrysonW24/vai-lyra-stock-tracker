import { describe, expect, it } from 'vitest';
import { MIN_SPELLS, ROUND_TRIP_COST_PCT, oncePerSetup, oncePerStretch, testScore, verdictWords, type ScoreTestRow } from '../score-test';

/**
 * These keep the test of the score honest: one count per setup, the same hours for both sides, costs charged
 * where they are paid, and no verdict from one lucky stretch.
 */
const DAY = 86_400_000;
const START = Date.UTC(2026, 5, 15, 14);

function setup(symbol: string, day: number, returnPct: number | null, scan: number | null = 0, index: number | null = 0, status = 'strong_setup'): ScoreTestRow {
  return {
    symbol,
    signal_status: status,
    signal_candle_time: new Date(START + day * DAY).toISOString(),
    return_1d: null,
    return_5d: null,
    return_20d: returnPct,
    return_60d: null,
    scan_return_20d: scan,
    index_return_20d: index,
  };
}

/** `perSpell` setups in each 28-day spell, each a different name, with the return for that spell. */
const spells = (returns: number[], perSpell = 5) =>
  returns.flatMap((value, spell) => Array.from({ length: perSpell }, (_, i) => setup(`S${spell}N${i}`, spell * 28 + (i % 20), value)));

const month = (rows: ScoreTestRow[], status = 'strong_setup') =>
  testScore(rows).bands.find((band) => band.signalStatus === status)!.horizons.find((row) => row.horizon === '20d')!;

describe('oncePerSetup', () => {
  it('counts a name that stays in its band once, however many hours or weeks it stays', () => {
    const hourly = Array.from({ length: 30 }, (_, i) => setup('NVDA', i, i));
    expect(oncePerSetup(hourly).map((row) => row.return_20d)).toEqual([0]);
  });

  it('counts it again once it has been out of the band for more than a week', () => {
    const rows = [setup('NVDA', 0, 1), setup('NVDA', 2, 2), setup('NVDA', 9, 3), setup('NVDA', 17, 4)];
    expect(oncePerSetup(rows).map((row) => row.return_20d)).toEqual([1, 4]);
  });

  it('keeps the first signal whatever order the rows arrive in, and counts names and bands apart', () => {
    const rows = [setup('NVDA', 3, 2), setup('AMD', 1, 5), setup('NVDA', 0, 1), setup('NVDA', 1, 9, 0, 0, 'watchlist_setup')];
    expect(oncePerSetup(rows).map((row) => row.return_20d)).toEqual([1, 5, 9]);
  });
});

describe('oncePerStretch', () => {
  it('counts a stock once in each four weeks, however often it comes back', () => {
    // Out of the band for over a week each time, so the first counting would count all five.
    const rows = [setup('NVDA', 0, 1), setup('NVDA', 9, 2), setup('NVDA', 27, 3), setup('NVDA', 40, 4), setup('NVDA', 57, 5)];
    expect(oncePerStretch(rows, START).map((row) => row.return_20d)).toEqual([1, 4, 5]);
  });

  it('counts again on the first day of the next stretch, and counts names and bands apart', () => {
    const rows = [setup('NVDA', 28, 2), setup('NVDA', 27, 1), setup('AMD', 28, 3), setup('NVDA', 28, 4, 0, 0, 'watchlist_setup')];
    expect(oncePerStretch(rows, START).map((row) => row.return_20d)).toEqual([1, 2, 3, 4]);
  });
});

describe('testScore', () => {
  it('judges on one count per stock per stretch, and keeps the first counting beside it', () => {
    // One stock comes back in the same stretch with a big win: the first counting takes both, this one the first only.
    const rows = [setup('A', 0, 1.3), setup('A', 14, 21.3), setup('B', 1, 1.3), setup('B', 30, 1.3)];
    const test = testScore(rows);
    expect(test.bands[0].setups).toBe(3);
    expect(month(rows).scan).toMatchObject({ n: 3, spells: 2 });
    expect(month(rows).scan!.differencePct).toBeCloseTo(1, 10);
    expect(test.firstCounting).toMatchObject({ setups: 4, scan: { n: 4 }, index: { n: 4 } });
    expect(test.firstCounting!.scan!.differencePct).toBeCloseTo(6, 10);
  });

  it('counts its stretches from the first signal in the record, though that one cannot be measured', () => {
    const rows = [setup('A', 0, null), setup('B', 27, 2), setup('C', 28, 2)];
    expect(month(rows).scan).toMatchObject({ n: 2, spells: 2 });
  });

  it('says which score it tests and the day it started', () => {
    expect(testScore([setup('A', 0, 1)])).toMatchObject({ basis: 'hourly', startedOn: '2026-06-15', restartedOn: null });
  });

  it('starts again when the score changed: setups before that day are spent', () => {
    const rows = [...spells([3, 2, 4, 3, 2, 3]), setup('NEW', 200, 1.3)];
    const day = new Date(START + 200 * DAY).toISOString().slice(0, 10);
    const test = testScore(rows, day);
    expect(test).toMatchObject({ startedOn: day, restartedOn: day, passMark: 'too_early', firstCounting: { setups: 1 } });
    expect(test.bands[0].setups).toBe(1);
  });

  it('compares averages over the same setups, and takes the cost of trading off the setup', () => {
    const rows = [setup('A', 0, 4, 1, 2), setup('B', 1, 2, 1, 2), setup('C', 2, 50, null, null), setup('D', 3, null, 9, 9)];
    const { scan, index } = month(rows);
    // C has no yardstick and D no return yet: neither may move the comparison.
    expect(scan).toMatchObject({ n: 2, setupPct: 3, yardstickPct: 1 });
    expect(scan!.differencePct).toBeCloseTo(2 - ROUND_TRIP_COST_PCT, 10);
    expect(index).toMatchObject({ n: 2, setupPct: 3, yardstickPct: 2 });
    expect(index!.differencePct).toBeCloseTo(1 - ROUND_TRIP_COST_PCT, 10);
  });

  it('gives the gap one stretch at a time, on the setups the verdict rests on', () => {
    const rows = [
      setup('A', 0, 5), setup('B', 3, 1),
      // Back within the stretch: not counted again. Then no yardstick, and a stretch with nothing measured.
      setup('A', 12, 40), setup('C', 5, 9, null), setup('A', 30, null),
      setup('A', 57, -2, 1), setup('W', 57, 30, 0, 0, 'watchlist_setup'),
    ];
    const { scan, stretches } = month(rows);
    expect(stretches).toEqual([
      { from: '2026-06-15', n: 2, differencePct: expect.closeTo(3 - ROUND_TRIP_COST_PCT, 10) },
      { from: '2026-08-10', n: 1, differencePct: expect.closeTo(-3 - ROUND_TRIP_COST_PCT, 10) },
    ]);
    // Together they are the gap and the count shown above them.
    expect(stretches!.reduce((sum, s) => sum + s.n, 0)).toBe(scan!.n);
    expect(stretches!.reduce((sum, s) => sum + s.n * s.differencePct, 0) / scan!.n).toBeCloseTo(scan!.differencePct, 10);
    expect(month(rows, 'watchlist_setup')).not.toHaveProperty('stretches');
  });

  it('says nothing where no row has a yardstick', () => {
    expect(month([setup('A', 0, 4, null, null)])).toMatchObject({ scan: null, index: null });
    expect(testScore([])).toEqual({ bands: [], passMark: 'too_early', waitingOn: null, listBeatFund: false });
  });

  it('gives no verdict from one good stretch, however many setups it holds', () => {
    const { scan } = month(spells([8], 200));
    expect(scan).toMatchObject({ n: 200, spells: 1, verdict: 'too_early' });
  });

  it('is ahead or behind only when the gap holds across spells', () => {
    expect(month(spells([3, 2, 4, 3, 2, 3])).scan!.verdict).toBe('ahead');
    expect(month(spells([-3, -2, -4, -3, -2, -3])).scan!.verdict).toBe('behind');
    // The same kind of average, but one spell carries it.
    expect(month(spells([20, -1, 0, -1, 1, 0])).scan!.verdict).toBe('no_clear_difference');
    expect(month(spells([3, 2, 4, 3, 2]), 'strong_setup').scan).toMatchObject({ spells: MIN_SPELLS - 1, verdict: 'too_early' });
  });

  it('works out from the scatter how small a gap it could show, and when a one-point gap would show', () => {
    const wild = month(spells([12, -10, 9, -11, 12, -10])).scan!;
    const calm = month(spells([0.4, 0.3, 0.4, 0.2, 0.3, 0.4])).scan!;
    expect(wild.detectablePct! > 5).toBe(true);
    expect(wild.enoughFrom! > '2027-12-31').toBe(true);
    expect(calm.detectablePct! < 1).toBe(true);
    expect(calm.enoughFrom).toBe(null);
    expect(calm.spellsNeeded).toBe(null);
  });

  describe('the pass mark', () => {
    // Every other spell the market falls. `gap` is what setups made over holding, before costs.
    const run = (gapUp: number, gapDown: number, count = 8) =>
      Array.from({ length: count }, (_, spell) => {
        const held = spell % 2 ? -5 : 5;
        const gap = (spell % 2 ? gapDown : gapUp) + (spell % 3) * 0.1;
        return Array.from({ length: 5 }, (_, i) => setup(`S${spell}N${i}`, spell * 28 + i, held + gap, held, held));
      }).flat();

    it('passes only when setups are ahead in rising and in falling markets', () => {
      expect(testScore(run(3, 3)).passMark).toBe('passed');
      expect(testScore(run(8, -0.5, 60)).passMark).toBe('not_passed');
    });

    it('does not pass an edge that costs eat, or a loss', () => {
      expect(testScore(run(0.1, 0.1)).passMark).toBe('not_passed');
      expect(testScore(run(-3, -3)).passMark).toBe('not_passed');
    });

    it('says too early, not failed, when the history could not have shown an edge', () => {
      expect(testScore(run(3, 3, 3)).passMark).toBe('too_early');
      expect(testScore(spells([12, -10, 9, -11, 12, -10])).passMark).toBe('too_early');
    });

    it('cannot pass on a market that only ever rose', () => {
      const rose = Array.from({ length: 8 }, (_, spell) => Array.from({ length: 5 }, (_, i) => setup(`S${spell}N${i}`, spell * 28 + i, 8 + (spell % 3) * 0.1, 5, 5))).flat();
      expect(testScore(rose).passMark).toBe('too_early');
    });

    // One setup a day, each a different name, ahead throughout; the market falls only on the days `fell` picks.
    const daily = (fell: (day: number) => boolean) =>
      Array.from({ length: 8 * 28 }, (_, day) => setup(`D${day}`, day, (fell(day) ? -2 : 2) + 6 + (day % 3) * 0.1, fell(day) ? -2 : 2, fell(day) ? -2 : 2));

    it('gives the first counting its own mark, which can differ', () => {
      expect(testScore(run(3, 3)).firstCounting!.passMark).toBe('passed');
      // Each stock comes back ten days later at a heavy loss: counted at first, left out now.
      const rows = run(3, 3);
      const back = rows.map((row) => ({ ...row, return_20d: row.return_20d! - 12, signal_candle_time: new Date(Date.parse(row.signal_candle_time!) + 10 * DAY).toISOString() }));
      expect(testScore([...rows, ...back])).toMatchObject({ passMark: 'passed', firstCounting: { passMark: 'not_passed' } });
    });

    it('cannot pass on one falling stretch, however its days sit in the calendar', () => {
      const rows = daily((day) => Math.floor(day / 28) === 4);
      expect(month(rows)).toMatchObject({ scan: { spells: 8, verdict: 'ahead' }, rising: { spells: 7 }, falling: { spells: 1 } });
      expect(testScore(rows).passMark).toBe('too_early');
    });

    it('counts two falling stretches as two, though the falls came close together', () => {
      const rows = daily((day) => day >= 4 * 28 - 3 && day < 4 * 28 + 3);
      expect(month(rows).falling).toMatchObject({ n: 6, spells: 2 });
      expect(testScore(rows).passMark).toBe('passed');
    });
  });

  describe('what a verdict waits on', () => {
    // The shape of the live record on 24 Dec 2026: level with the scanned list, well ahead of the fund.
    const againstList = [1.2, -0.8, 1.0, -0.6, 0.9, -0.5];
    const againstFund = [6, 2, 7, 1, 6, 2];
    const levelWithList = againstList.flatMap((gap, spell) =>
      Array.from({ length: 20 }, (_, i) => setup(`S${spell}N${i}`, spell * 28 + i, 5, 5 - ROUND_TRIP_COST_PCT - gap, 5 - ROUND_TRIP_COST_PCT - againstFund[spell])),
    );

    it('names the comparison that is not clear yet, never the one that already is', () => {
      const test = testScore(levelWithList);
      const { scan, index } = month(levelWithList);
      expect([scan!.verdict, index!.verdict]).toEqual(['no_clear_difference', 'ahead']);
      // The fund's own date is years later, and is not the one a reader is waiting for.
      expect(index!.enoughFrom! > scan!.enoughFrom!).toBe(true);
      expect(test.passMark).toBe('too_early');
      expect(test.waitingOn).toEqual({ yardstick: 'scan', detectablePct: scan!.detectablePct, enoughFrom: scan!.enoughFrom, spells: scan!.spells, spellsNeeded: scan!.spellsNeeded });
      // The two counts and the day are one answer: the last stretch needed, and the one after it to run.
      expect(scan!.spellsNeeded! > scan!.spells).toBe(true);
    });

    it('says a lead over the fund is the list\'s when the average scanned stock had it too', () => {
      expect(testScore(levelWithList).listBeatFund).toBe(true);
      // Clearly ahead of both: the lead is the score's own.
      expect(testScore(spells([3, 3.1, 2.9, 3, 3.1, 2.9, 3, 3.1])).listBeatFund).toBe(false);
    });

    it('waits on nothing once there is a verdict', () => {
      expect(testScore(spells([3, 3.1, 2.9, 3, 3.1, 2.9, 3, 3.1])).waitingOn).toBeNull();
      expect(testScore(spells([-3, -3.1, -2.9, -3, -3.1, -2.9, -3, -3.1])).waitingOn).toBeNull();
    });
  });

  it('has plain words for every verdict', () => {
    expect(verdictWords('behind', 'a Nasdaq-100 fund')).toBe('So far Strong setups have done worse than a Nasdaq-100 fund.');
    expect(verdictWords('too_early', 'a Nasdaq-100 fund')).toContain('too early');
  });
});
