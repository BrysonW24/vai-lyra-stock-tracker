import { describe, expect, it } from 'vitest';
import { picksProof, type RaisedFlag } from '../picks-proof';
import { testScore, type ScoreTestRow } from '../score-test';

const DAY = 86_400_000;
/** Monday 15 June 2026, 10am in New York. */
const START = Date.UTC(2026, 5, 15, 14);
/** Long after every idea below is due. */
const LATER = new Date('2027-06-30T20:00:00Z');

const at = (day: number) => new Date(START + day * DAY).toISOString();

/** A row as signal_outcomes holds it: percents, and null for a result that is not in. */
function idea(symbol: string, day: number, result: number | null, fund: number | null = 0, more: Partial<ScoreTestRow> = {}): ScoreTestRow {
  return {
    symbol, signal_status: 'strong_setup', signal_candle_time: at(day),
    return_1d: null, return_5d: null, return_20d: result, return_60d: null,
    scan_return_20d: fund, index_return_20d: fund, ...more,
  };
}

const flag = (symbol: string, day: number): RaisedFlag => ({ symbol, signal_status: 'strong_setup', signal_candle_time: at(day) });

describe('the money', () => {
  it('puts the same amount in each idea and in the fund, and takes costs off the idea only', () => {
    const proof = picksProof([idea('AAA', 0, 10, 4), idea('BBB', 1, -20, 4)], { now: LATER });
    expect(proof.money!.putIn).toBe(2000);
    expect(proof.money!.picks).toBeCloseTo(1097 + 797, 6);
    expect(proof.money!.fund).toBeCloseTo(2080, 6);
    expect(proof.money!.gap).toBeCloseTo(-186, 6);
    expect(proof.beatFund).toBe(1);
    expect([proof.from, proof.to]).toEqual(['2026-06-15', '2026-06-16']);
  });

  it('agrees with the market test: the gap per 100 is the test\'s own gap', () => {
    const rows = Array.from({ length: 24 }, (_, i) => idea(`S${i}`, i * 5, (i % 7) - 3, (i % 4) - 1));
    const test = testScore(rows).bands[0].horizons.find((row) => row.horizon === '20d')!.index!;
    const proof = picksProof(rows, { now: LATER });
    expect(proof.compared).toBe(test.n);
    expect((100 * proof.money!.gap) / proof.money!.putIn).toBeCloseTo(test.differencePct, 9);
  });

  it('counts a stock flagged every hour once, at its first flag', () => {
    const hourly = Array.from({ length: 30 }, (_, i) => idea('AAA', i / 24, i, 0));
    const proof = picksProof(hourly, { now: LATER });
    expect(proof.ideas).toBe(1);
    expect(proof.money!.picks).toBeCloseTo(997, 6);
  });

  it('leaves out ideas that were not Strong', () => {
    expect(picksProof([idea('AAA', 0, 10, 0, { signal_status: 'watchlist_setup' })], { now: LATER }).ideas).toBe(0);
  });

  it('says nothing, never nought, when none can be compared', () => {
    const proof = picksProof([], { now: LATER, raised: [] });
    expect(proof).toMatchObject({ ideas: 0, compared: 0, money: null, from: null, to: null, few: true, mayClaim: false });
  });

  it('reads each length of time from its own columns', () => {
    const row = idea('AAA', 0, 10, 0, { return_60d: 50, index_return_60d: 20, return_5d: 1 });
    expect(picksProof([row], { now: LATER, horizon: '60d' }).money!.gap).toBeCloseTo(297, 6);
    expect(picksProof([row], { now: LATER, horizon: '5d' }).noFund).toEqual([{ symbol: 'AAA', day: '2026-06-15' }]);
  });
});

describe('every idea is counted somewhere', () => {
  it('names an idea whose price stopped, and one with no fund figure', () => {
    const proof = picksProof([idea('GOOD', 0, 5, 1), idea('GONE', 0, null, null), idea('BOUGHT', 1, 30, null)], { now: LATER });
    expect(proof.noPrice).toEqual([{ symbol: 'GONE', day: '2026-06-15' }]);
    expect(proof.noFund).toEqual([{ symbol: 'BOUGHT', day: '2026-06-16' }]);
    expect(proof.compared + proof.waiting + proof.noPrice.length + proof.noFund.length).toBe(proof.ideas);
    expect(proof.money!.putIn).toBe(1000);
  });

  it('waits for an idea whose days are not up, then calls it unpriced', () => {
    const young = [idea('AAA', 0, null, null)];
    expect(picksProof(young, { now: new Date('2026-07-10T20:00:00Z') })).toMatchObject({ waiting: 1, noPrice: [] });
    expect(picksProof(young, { now: LATER }).waiting).toBe(0);
  });

  it('finds a flag that never got a saved row', () => {
    const raised = [flag('GOOD', 0), flag('GOOD', 0.1), flag('GONE', 2), flag('GONE', 2.1), { ...flag('MAYBE', 2), signal_status: 'watchlist_setup' }];
    const proof = picksProof([idea('GOOD', 0, 5, 1)], { now: LATER, raised });
    expect(proof).toMatchObject({ ideas: 2, compared: 1, raisedChecked: true });
    expect(proof.noPrice.map((one) => one.symbol)).toEqual(['GONE']);
  });

  it('counts the flags even when no row was saved at all', () => {
    expect(picksProof([], { now: LATER, raised: [flag('GONE', 0), flag('GONE', 40)] }).noPrice).toHaveLength(2);
  });

  it('says when the flags themselves were not read', () => {
    expect(picksProof([idea('GOOD', 0, 5, 1)], { now: LATER }).raisedChecked).toBe(false);
  });

  it('dates an idea on its own exchange', () => {
    // Tuesday 16 June, 10am in Sydney, is still Monday in New York.
    const row = idea('BHP.AX', 0, 3, null, { signal_candle_time: '2026-06-16T00:00:00Z' });
    expect(picksProof([row], { now: LATER }).noFund).toEqual([{ symbol: 'BHP.AX', day: '2026-06-16' }]);
  });
});

describe('what may be claimed', () => {
  // Every other four weeks the market falls. `gap` is what the ideas made over holding, before costs.
  const run = (gap: number, count = 8) =>
    Array.from({ length: count }, (_, spell) => {
      const held = spell % 2 ? -5 : 5;
      return Array.from({ length: 5 }, (_, i) => idea(`S${spell}N${i}`, spell * 28 + i, held + gap + (spell % 3) * 0.1, held));
    }).flat();

  it('claims nothing from a big lead the market test has not passed', () => {
    const proof = picksProof(run(20, 3), { now: LATER });
    expect(proof.money!.gap).toBeGreaterThan(0);
    expect(proof).toMatchObject({ mark: 'too_early', mayClaim: false, few: true });
  });

  it('may claim once the test has passed, over its own 20 days and no other', () => {
    expect(picksProof(run(3), { now: LATER })).toMatchObject({ mark: 'passed', mayClaim: true });
    expect(picksProof(run(3), { now: LATER, horizon: '60d' })).toMatchObject({ mark: 'passed', mayClaim: false });
  });

  it('says the picks came out behind when they did', () => {
    const proof = picksProof(run(-3), { now: LATER });
    expect(proof.money!.gap).toBeLessThan(0);
    expect(proof).toMatchObject({ mark: 'not_passed', mayClaim: false });
  });
});
