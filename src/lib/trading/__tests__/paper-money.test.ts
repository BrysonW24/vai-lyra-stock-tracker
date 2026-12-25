/**
 * A practice account holding Australian and American shares: each price stays in its own currency, and
 * the account's own figures are in its own currency at a dated rate.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const fx = vi.hoisted(() => ({ rate: null as null | { rate: number; from: string; to: string; session: string }, asked: 0 }));
vi.mock('@/lib/fx', async (original) => ({
  ...(await original<typeof import('@/lib/fx')>()),
  fxRate: async () => {
    fx.asked += 1;
    return fx.rate;
  },
}));
vi.mock('@/lib/cache', async (original) => ({
  ...(await original<typeof import('@/lib/cache')>()),
  cached: async (_key: string, _ttl: number, read: () => Promise<unknown>) => read(),
}));

import { rollupPersisted } from '../paper-account-repo';
import { paperRates, ratesFrom } from '../paper-money';

const RATE = { rate: 0.65, from: 'AUD', to: 'USD', session: '2026-12-24' };
const prices: Record<string, number> = { 'BHP.AX': 44, NVDA: 120, 'ABBN.SW': 50 };
const roll = (symbols: string[], over: Partial<Parameters<typeof rollupPersisted>[0]> = {}) =>
  rollupPersisted({
    positions: symbols.map((symbol) => ({ symbol, quantity: 10, average_price: symbol === 'BHP.AX' ? 40 : 100 })),
    feesBySymbol: { 'BHP.AX': 2 },
    priceOf: (symbol) => prices[symbol] ?? 0,
    startingCash: 5000,
    equityCurve: [],
    fillCount: symbols.length,
    currency: 'USD',
    rates: ratesFrom([RATE], 'USD'),
    ...over,
  });

afterEach(() => Object.assign(fx, { rate: null, asked: 0 }));

describe('a practice account in two currencies', () => {
  it('adds an Australian share up in US dollars and leaves its prices in Australian dollars', () => {
    const account = roll(['BHP.AX', 'NVDA']);
    const bhp = account.positions.find((p) => p.symbol === 'BHP.AX');
    // A$440 now, A$400 paid, A$2 in fees: US$286 and US$24.70.
    expect(bhp).toMatchObject({ avgEntryPrice: 40, currentPrice: 44, currency: 'AUD', marketValue: 286, unrealisedPnl: 24.7 });
    expect(account.totalInvested).toBe(1260);
    expect(account.marketValue).toBe(1486);
    expect(account.equity).toBe(5224.7);
    expect(account.rates).toEqual([RATE]);
    expect(account.notCounted).toBeUndefined();
  });

  it('adds an American share up in Australian dollars for an account kept in them', () => {
    const account = roll(['BHP.AX', 'NVDA'], { currency: 'AUD', rates: ratesFrom([{ rate: 1.5, from: 'USD', to: 'AUD', session: '2026-12-24' }], 'AUD') });
    // BHP: A$440 now, A$400 paid, A$2 in fees. NVDA: US$1,200 now, US$1,000 paid.
    expect(account).toMatchObject({ currency: 'AUD', marketValue: 2240, totalInvested: 1900, equity: 5338 });
    expect(account.positions.find((p) => p.symbol === 'NVDA')).toMatchObject({ currentPrice: 120, currency: 'USD', marketValue: 1800 });
  });

  it('gives the same percentage in either currency', () => {
    expect(roll(['BHP.AX']).positions[0].unrealisedPnlPct).toBe(roll(['BHP.AX'], { rates: { perUnit: () => 1, used: [] } }).positions[0].unrealisedPnlPct);
  });

  it('lists a share it has no rate for, and keeps it out of every total', () => {
    const account = roll(['BHP.AX', 'NVDA'], { rates: ratesFrom([], 'USD') });
    expect(account.positions.map((p) => p.symbol).sort()).toEqual(['BHP.AX', 'NVDA']);
    expect(account).toMatchObject({ notCounted: ['BHP.AX'], openPositions: 2, marketValue: 1200, totalInvested: 1000, equity: 5200 });
  });

  it('never counts a currency it cannot name as dollars', () => {
    const account = roll(['ABBN.SW']);
    expect(account).toMatchObject({ notCounted: ['ABBN.SW'], marketValue: 0, equity: 5000 });
    expect(account.positions[0]).toMatchObject({ currency: null, notCounted: true });
  });

  it('names a share that was sold when its result could not be counted', () => {
    expect(roll([], { closedNotCounted: ['BHP.AX', 'BHP.AX'] }).notCounted).toEqual(['BHP.AX']);
  });
});

describe('the rate', () => {
  it('is not looked up for an Australian account of Australian shares', async () => {
    const rates = await paperRates(['BHP.AX'], 'AUD');
    expect(fx.asked).toBe(0);
    expect(rates.perUnit('BHP.AX')).toBe(1);
  });

  it('is not looked up for an account of American shares', async () => {
    const rates = await paperRates(['NVDA', 'AAPL'], 'USD');
    expect(fx.asked).toBe(0);
    expect(rates.perUnit('NVDA')).toBe(1);
  });

  it('is none, never one for one, when it cannot be read', async () => {
    const rates = await paperRates(['BHP.AX'], 'USD');
    expect(fx.asked).toBe(1);
    expect(rates.perUnit('BHP.AX')).toBeNull();
    expect(rates.used).toEqual([]);
  });

  it('is used with its day when it can', async () => {
    fx.rate = RATE;
    const rates = await paperRates(['NVDA', 'BHP.AX'], 'USD');
    expect(rates.perUnit('BHP.AX')).toBe(0.65);
    expect(rates.used).toEqual([RATE]);
  });
});
