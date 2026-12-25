/** The real goal on the Test an idea page: ahead or behind in the same words and shape, and every state it can be in. */
import { describe, expect, it } from 'vitest';
import type { SavedGoal } from '@/lib/goal-input';
import type { GoalNow } from '@/lib/goal-now';
import { standingOn } from '@/lib/goal';
import { holdingsPriced, loopGoal } from '@/lib/loop/goal';

const TODAY = '2026-12-24';
const goal = { kind: 'amount', targetValue: 100_000, targetDate: '2030-06-23', startAmount: 30_000, startDate: '2026-06-23', monthlyAddition: 500, currency: 'AUD' } as SavedGoal;
const now = (amount: number, over: Partial<GoalNow> = {}): GoalNow => ({ amount, currency: 'AUD', note: null, empty: false, uncounted: false, ...over });
const read = (amount: number, over: Partial<Parameters<typeof loopGoal>[0]> = {}) => loopGoal({ saved: { state: 'saved', goal }, live: true, unread: false, now: now(amount), today: TODAY, ...over });
const expected = standingOn(goal, TODAY, 30_000).expected as number;

describe('the goal card', () => {
  it('says ahead, by the gap, with what they have past the path mark', () => {
    const shown = read(expected + 2300);
    expect(shown).toMatchObject({ state: 'standing', label: 'Ahead of your path', figure: 'A$2,300' });
    if (shown.state !== 'standing') throw new Error('no standing');
    expect(shown.bar?.have).toBeGreaterThan(shown.bar?.path ?? 1);
    expect(shown.bar?.have).toBeLessThanOrEqual(1);
    expect(shown.since.day).toBe('2026-06-23');
  });

  it('says behind in the same shape, with the gap as plain and as large', () => {
    const ahead = read(expected + 2300);
    const behind = read(expected - 2300);
    expect(behind).toMatchObject({ state: 'standing', label: 'Behind your path', figure: 'A$2,300' });
    if (behind.state !== 'standing' || ahead.state !== 'standing') throw new Error('no standing');
    expect(Object.keys(behind).sort()).toEqual(Object.keys(ahead).sort());
    expect(behind.bar?.path).toBeGreaterThan(behind.bar?.have ?? 1);
    expect(behind.bar?.path).toBeLessThanOrEqual(1);
  });

  it('counts money in less than they started with as a minus, never as nothing', () => {
    const shown = read(28_000);
    if (shown.state !== 'standing') throw new Error('no standing');
    expect(shown.since.change).toBe('-A$2,000');
  });

  it('keeps no goal, a goal that was not read and a visitor apart', () => {
    expect(read(40_000, { saved: { state: 'none' } })).toEqual({ state: 'none' });
    expect(read(40_000, { saved: { state: 'unread' } })).toEqual({ state: 'unread' });
    expect(read(40_000, { unread: true })).toEqual({ state: 'unread' });
    expect(read(40_000, { saved: { state: 'signed_out' } })).toEqual({ state: 'signed_out' });
    expect(read(40_000, { live: false })).toEqual({ state: 'signed_out' });
  });

  it('is not ahead or behind for someone with no holdings and no cash saved, on the first day or years later', () => {
    for (const today of [TODAY, '2029-06-23']) {
      expect(read(0, { now: now(0, { empty: true }), today })).toEqual({ state: 'no_standing', lines: ['No holdings or cash saved yet, so there is nothing to compare with your path.'] });
    }
  });

  it('gives the reason and no figure when holdings could not be added up, or are in another currency', () => {
    const uncounted = read(0, { now: now(0, { uncounted: true }) });
    const other = read(0, { now: now(40_000, { currency: 'USD' }) });
    for (const shown of [uncounted, other]) {
      expect(shown.state).toBe('no_standing');
      if (shown.state === 'no_standing') expect(shown.lines.length).toBeGreaterThan(0);
    }
  });
});

describe('where the goal card\'s amount comes from', () => {
  const nvda = { symbol: 'NVDA', currentPrice: 180, priceAsOf: '2026-12-22T21:00:00Z' };
  const aapl = { symbol: 'AAPL', currentPrice: 198, priceAsOf: '2026-12-18T21:00:00Z' };

  it('reads the source and the days of the holdings\' prices', () => {
    expect(holdingsPriced([nvda, aapl])).toEqual({ source: 'Yahoo Finance', from: '2026-12-18', to: '2026-12-22' });
    expect(holdingsPriced([nvda, { symbol: 'CBA.AX', currentPrice: 160, priceAsOf: '2026-12-22T05:10:00Z', priceSource: 'EODHD' }])).toMatchObject({ source: 'Yahoo Finance and EODHD' });
    expect(holdingsPriced([{ symbol: 'NVDA', currentPrice: 180 }])).toBe('unknown');
  });

  it("takes the day from the price's own day before its stamp", () => {
    // Read on Wednesday 23 December, but the bar the price is from is Tuesday's.
    const read = { symbol: 'NVDA', currentPrice: 180, priceAsOf: '2026-12-23T15:00:00Z' };
    expect(holdingsPriced([read])).toMatchObject({ from: '2026-12-23', to: '2026-12-23' });
    expect(holdingsPriced([{ ...read, priceBarDay: '2026-12-22' }])).toMatchObject({ from: '2026-12-22', to: '2026-12-22' });
    expect(holdingsPriced([{ ...read, priceSessionDate: '2026-12-21' }])).toMatchObject({ from: '2026-12-21', to: '2026-12-21' });
    expect(holdingsPriced([{ ...read, priceBarDay: '2026-12-22', priceSessionDate: '2026-12-21' }])).toMatchObject({ to: '2026-12-22' });
  });

  it('leaves out a holding with no price: it is in no total, so it adds no source and no day', () => {
    const unpriced = { symbol: 'CBA.AX', priceAsOf: '2026-12-10T05:10:00Z', priceSource: 'EODHD' };
    expect(holdingsPriced([nvda, unpriced])).toEqual({ source: 'Yahoo Finance', from: '2026-12-22', to: '2026-12-22' });
    expect(holdingsPriced([unpriced, { symbol: 'AAPL', currentPrice: Number.NaN }])).toBeNull();
    expect(holdingsPriced([])).toBeNull();
  });

  it('names the prices with their days, the cash, and what the total leaves out or converts', () => {
    const shown = read(40_000, { cash: true, priced: holdingsPriced([nvda, aapl]), now: now(40_000, { note: 'US$2,000 converted at A$1.52, 22 Dec' }) });
    if (shown.state !== 'standing') throw new Error('no standing');
    expect(shown.sources).toEqual([
      { text: 'Holdings: Yahoo Finance prices', from: '2026-12-18', to: '2026-12-22' },
      { text: 'Cash: the amount you saved' },
      { text: 'US$2,000 converted at A$1.52, 22 Dec' },
    ]);
  });

  it('says so when the day of the prices is not known, and names no price source for cash alone', () => {
    const unknown = read(40_000, { priced: 'unknown' });
    const cashOnly = read(40_000, { cash: true });
    const noCash = read(40_000, { priced: holdingsPriced([nvda]) });
    for (const shown of [unknown, cashOnly]) if (shown.state !== 'standing') throw new Error('no standing');
    expect(unknown.state === 'standing' && unknown.sources[0]).toEqual({ text: 'Holdings: the day of their prices is not known' });
    expect(cashOnly.state === 'standing' && cashOnly.sources).toEqual([{ text: 'Cash: the amount you saved' }]);
    // With no cash saved, no cash is named.
    expect(noCash.state === 'standing' && noCash.sources).toEqual([{ text: 'Holdings: Yahoo Finance prices', from: '2026-12-22', to: '2026-12-22' }]);
  });
});
