// @vitest-environment jsdom
/** A level written before a share split is read in the new shares, or not checked at all. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { planStatus, saveDevicePlan, loadDevicePlans, type PlanRead } from '@/lib/holding-plans';
import { laterDate, readLevel, sessionToday, setDay } from '@/lib/level-splits';
import { buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { addLocalWatchItem, loadLocalWatchlist, saveLocalWatchlist } from '@/lib/local-watchlist';
import { demoDashboardData } from '@/lib/demo-data';

const TODAY = '2026-12-07';
const split = { splits: [{ date: '2026-11-20', factor: 10, label: '10-for-1' }] };

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) },
    configurable: true,
  });
});

describe('readLevel', () => {
  it('divides a dated level by every split since it was set', () => {
    expect(readLevel('NVDA', 1000, '2026-11-01', split, TODAY)).toMatchObject({ state: 'converted', level: 100 });
    const two = { splits: [...split.splits, { date: '2026-12-01', factor: 2, label: '2-for-1' }] };
    expect(readLevel('NVDA', 1000, '2026-11-01', two, TODAY).level).toBe(50);
  });

  it('keeps a level set after the split, or on a name with none', () => {
    expect(readLevel('NVDA', 100, '2026-11-25', split, TODAY)).toEqual({ state: 'as_set', level: 100, note: null });
    expect(readLevel('NVDA', 100, null, { splits: [] }, TODAY).level).toBe(100);
  });

  it('does not check an undated level after a split, or one with no history to read', () => {
    expect(readLevel('NVDA', 1000, undefined, split, TODAY)).toMatchObject({ state: 'unchecked', level: null });
    expect(readLevel('NVDA', 1000, '2026-11-01', null, TODAY)).toMatchObject({ state: 'unchecked', level: null });
    expect(readLevel('NVDA', 1000, '2026-11-01', undefined, TODAY)).toMatchObject({ state: 'loading', level: null });
  });

  it('takes the later of two saved dates', () => {
    expect(laterDate('2026-01-01', '2026-02-01')).toBe('2026-02-01');
    expect(laterDate(undefined, null)).toBeNull();
  });
});

describe('Solo watch levels', () => {
  const signal = { ...demoDashboardData.signals[0], symbol: 'NVDA', close: 110, score: 90 };

  it('draws no trigger or distance while splits load, or on an undated level', () => {
    for (const history of [undefined, split, null]) {
      const [row] = buildLocalWatchlistRows([{ symbol: 'NVDA', targetBuyPrice: 1000 }], [signal], {}, () => history);
      expect(row.triggerState).not.toBe('triggered');
      expect(row.levelUnchecked).toBe(true);
      expect(row.distanceToTarget).toBeNaN();
    }
  });

  it('dates a level when it is set and leaves an old undated one undated', () => {
    window.localStorage.setItem('lyra.watchlist.items', JSON.stringify([{ symbol: 'NVDA', targetBuyPrice: 1000 }]));
    saveLocalWatchlist([{ symbol: 'NVDA', targetBuyPrice: 1000 }, { symbol: 'AMD', targetBuyPrice: 90 }]);
    const [nvda, amd] = loadLocalWatchlist();
    expect(nvda.levelSetAt).toBeUndefined();
    expect(amd.levelSetAt).toBeDefined();
    addLocalWatchItem({ symbol: 'NVDA', targetBuyPrice: 100 });
    expect(loadLocalWatchlist().find((item) => item.symbol === 'NVDA')?.levelSetAt).toBeDefined();
  });
});

describe('holding plan levels', () => {
  const read = (levelSetAt?: string): PlanRead => ({
    state: 'ready',
    plans: new Map([['NVDA', { symbol: 'NVDA', reason: '', level: 1000, reviewDate: null, ...(levelSetAt ? { levelSetAt } : {}) }]]),
  });

  it('compares the price with the level in today\'s shares, or says it is not checked', () => {
    expect(planStatus(read('2026-11-01'), 'NVDA', 110, 'USD', TODAY, split).text).toBe('Above your level of US$100.00 (adjusted for a share split)');
    const unchecked = planStatus(read(), 'NVDA', 110, 'USD', TODAY, split).text;
    expect(unchecked).toContain('set before a share split');
    expect(unchecked).not.toMatch(/Below|Above/);
  });

  it('dates a device level only when it changes', () => {
    window.localStorage.setItem('lyra.holding.plans', JSON.stringify([{ symbol: 'NVDA', reason: '', level: 1000, reviewDate: null }]));
    saveDevicePlan(null, { symbol: 'NVDA', reason: 'chips', level: 1000, reviewDate: null });
    expect(loadDevicePlans(null)[0].levelSetAt).toBeUndefined();
    saveDevicePlan(null, { symbol: 'NVDA', reason: 'chips', level: 100, reviewDate: null });
    expect(loadDevicePlans(null)[0].levelSetAt).toBeDefined();
  });
});

describe('the set day, as the scanner reads it', () => {
  it('is the session day on the exchange the name trades on', () => {
    // 02:00 UTC on the split day is still the evening before in New York: the level is in old shares.
    expect(readLevel('NVDA', 1000, '2026-11-20T02:00:00Z', split, TODAY).level).toBe(100);
    // 9am in New York on the split day: the session has not opened, so the price the reader saw
    // when typing the level was still the close before the split.
    expect(readLevel('NVDA', 1000, '2026-11-20T14:00:00Z', split, TODAY).level).toBe(100);
    // 10am in New York: the split-day session is open, the level is in new shares.
    expect(readLevel('NVDA', 1000, '2026-11-20T15:00:00Z', split, TODAY).level).toBe(1000);
  });

  it('reads an ASX name on the Sydney session, not the New York day', () => {
    // 11:30am in Sydney on the 20th, after the ASX opened on the split day. In New York it is still
    // the evening of the 19th, which used to make this level look older than the split.
    expect(setDay('2026-11-20T00:30:00Z', 'BHP.AX')).toBe('2026-11-20');
    expect(readLevel('BHP.AX', 50, '2026-11-20T00:30:00Z', split, TODAY).level).toBe(50);
    // 9am in Sydney on the 20th, before the open: still the session of the 19th.
    expect(setDay('2026-11-19T22:00:00Z', 'BHP.AX')).toBe('2026-11-19');
    expect(readLevel('BHP.AX', 50, '2026-11-19T22:00:00Z', split, TODAY).level).toBe(5);
    // A bare date is taken as that day on either exchange.
    expect(setDay('2026-11-20', 'BHP.AX')).toBe('2026-11-20');
    expect(setDay('2026-11-20', 'NVDA')).toBe('2026-11-20');
  });

  it('leaves an undated level unchecked after any split in the past year, however small', () => {
    const small = { splits: [{ date: '2026-06-10', factor: 1.2, label: '6-for-5' }] };
    expect(readLevel('NVDA', 100, null, small, TODAY).state).toBe('unchecked');
  });
});

describe('today, when no day is passed', () => {
  const upcoming = { splits: [{ date: '2026-12-11', factor: 10, label: '10-for-1' }] };
  const signal = { ...demoDashboardData.signals[0], close: 110, score: 90 };
  afterEach(() => vi.useRealTimers());

  it('is the New York session for a US name, not the UTC day', () => {
    // 02:00 UTC on the 11th is 9pm on the 10th in New York: the split dated the 11th has not happened.
    vi.useFakeTimers({ now: new Date('2026-12-11T02:00:00Z') });
    expect(readLevel('NVDA', 1000, '2026-12-01T16:00:00Z', upcoming)).toMatchObject({ state: 'as_set', level: 1000 });
    expect(sessionToday('NVDA')).toBe('2026-12-10');
    // The page builder reaches the same default: nothing is divided yet.
    const [row] = buildLocalWatchlistRows(
      [{ symbol: 'NVDA', targetBuyPrice: 1000, levelSetAt: '2026-12-01T16:00:00Z' }],
      [{ ...signal, symbol: 'NVDA' }],
      {},
      () => upcoming,
    );
    expect(row.levelUnchecked).toBeFalsy();
    expect(row.targetBuyZone).toBe(1000);

    // Once the session of the 11th is open in New York, it has.
    vi.setSystemTime(new Date('2026-12-11T15:00:00Z'));
    expect(readLevel('NVDA', 1000, '2026-12-01T16:00:00Z', upcoming)).toMatchObject({ state: 'converted', level: 100 });
  });

  it('is the Sydney session for an ASX name, not the UTC day', () => {
    // 23:30 UTC on the 10th is 10:30am on the 11th in Sydney: the ASX has opened on the split day.
    vi.useFakeTimers({ now: new Date('2026-12-10T23:30:00Z') });
    expect(readLevel('BHP.AX', 50, '2026-12-01T01:00:00Z', upcoming)).toMatchObject({ state: 'converted', level: 5 });
    expect(sessionToday('BHP.AX')).toBe('2026-12-11');
    // Half an hour before the open it is still the session of the 10th.
    vi.setSystemTime(new Date('2026-12-10T22:30:00Z'));
    expect(readLevel('BHP.AX', 50, '2026-12-01T01:00:00Z', upcoming)).toMatchObject({ state: 'as_set', level: 50 });
  });
});
