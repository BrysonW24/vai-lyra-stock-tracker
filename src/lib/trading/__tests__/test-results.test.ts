import { describe, expect, it } from 'vitest';
import type { PretendTrade, ResultStep } from '../pretend-trades';
import { testResults } from '../test-results';

const step = (days: 5 | 20 | 60, dueOn: string | null, pct: number | null = null, indexPct: number | null = 1.44): ResultStep => ({
  days, dueOn, state: pct === null ? 'due' : 'in', late: false, move: pct === null ? null : { pct, indexPct },
});
/** Day 20 was Tue 22 Dec 2026. The names are made up. */
const trade = (over: Partial<PretendTrade> = {}): PretendTrade => ({
  id: 'a', symbol: 'NWR', reason: null, lyraReasons: null, currency: 'USD', boughtOn: '2026-11-23', countedFrom: '2026-11-23', daysIn: 21, boughtPrice: 100,
  indexSymbol: 'QQQ', steps: [step(5, '2026-12-01', 0.4), step(20, '2026-12-22', 3.14), step(60, '2027-02-19')],
  latest: null, stop: null, target: null, sold: null, atSale: null, ...over,
});
/** 2pm in Sydney on that day. */
const on = (day: string) => new Date(`${day}T03:00:00Z`);

describe('testResults', () => {
  it('gives the check that came in this week, on the decimal place the pages print', () => {
    expect(testResults([trade()], on('2026-12-24'))).toEqual([{ id: 'a', symbol: 'NWR', days: 20, day: '2026-12-22', pct: 3.1, fundPct: 1.4, fund: 'Nasdaq-100 fund' }]);
  });
  it('says nothing until the figure is saved, however late it is', () => {
    const waiting = trade({ steps: [step(5, '2026-12-01', 0.4), step(20, '2026-12-22'), step(60, '2027-02-19')] });
    expect(testResults([waiting], on('2026-12-24'))).toEqual([]);
  });
  it('is news for seven days and no longer', () => {
    expect(testResults([trade()], on('2026-12-29'))).toHaveLength(1);
    expect(testResults([trade()], on('2026-12-30'))).toEqual([]);
    expect(testResults([trade()], on('2026-12-21'))).toEqual([]);
  });
  it('leaves out a check the trade was sold by, and keeps one from before the sale', () => {
    const sold = (day: string) => trade({ sold: { on: day, move: null } });
    expect(testResults([sold('2026-12-18')], on('2026-12-24'))).toEqual([]);
    expect(testResults([sold('2026-12-22')], on('2026-12-24'))).toEqual([]);
    expect(testResults([sold('2026-12-23')], on('2026-12-24'))).toHaveLength(1);
  });
  it('keeps a fund with no price as not known, never as nought', () => {
    const read = testResults([trade({ steps: [step(20, '2026-12-22', -0.04, null)] })], on('2026-12-24'))[0];
    expect(read).toMatchObject({ pct: 0, fundPct: null });
    // Never "-0.0%".
    expect(Object.is(read?.pct, -0)).toBe(false);
  });
  it('puts the newest first and skips a check with no known day', () => {
    const later = trade({ id: 'b', steps: [step(5, '2026-12-23', 1)] });
    const undated = trade({ id: 'c', steps: [step(60, null, 1)] });
    expect(testResults([trade(), later, undated], on('2026-12-24')).map(({ id }) => id)).toEqual(['b', 'a']);
  });
});
