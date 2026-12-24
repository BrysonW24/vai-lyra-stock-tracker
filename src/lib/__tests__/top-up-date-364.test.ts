/**
 * Follow-up to #364: a typed day on a top-up follows the account's rule (migration 093: the purchase day only moves
 * EARLIER), the card says so in a reader's date, and a fee on a held name is said to join the lot's fees.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { willRecord } from '@/components/chat/ChatWidget';
import { addLocalTradeLog } from '@/lib/local-trades';
import { addLocalHolding, loadLocalHoldings } from '@/lib/local-portfolio';
import { dayLabel } from '@/lib/local-day';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';

function makeWindowWithStorage() {
  const store = new Map<string, string>();
  return {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    dispatchEvent: () => true,
  };
}

beforeEach(() => {
  vi.stubGlobal('window', makeWindowWithStorage());
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ valid: true, price: 120 }) })));
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'USD', cashAvailable: 5000 } });
});
afterEach(() => vi.unstubAllGlobals());

const buy = (tradedOn: string) => addLocalTradeLog({ side: 'buy', symbol: 'AMD', notional: 600, shares: 5, price: 120, fee: 9.5, tradedOn, source: 'chat' });
const held = (purchaseDate: string) => addLocalHolding({ symbol: 'AMD', quantity: 10, averageBuyPrice: 100, purchaseDate, brokerageFee: 5 });

describe('Solo top-up day matches the account rule', () => {
  it('an earlier typed day moves the held lot back', async () => {
    held('2026-11-03');
    await buy('2026-10-20');
    expect(loadLocalHoldings().find((h) => h.symbol === 'AMD')?.purchaseDate).toBe('2026-10-20');
  });

  it('a later typed day leaves the held date, and the fee joins the lot\'s fees', async () => {
    held('2026-11-03');
    await buy('2026-12-09');
    const lot = loadLocalHoldings().find((h) => h.symbol === 'AMD')!;
    expect(lot.purchaseDate).toBe('2026-11-03');
    expect(lot.brokerageFee).toBe(14.5);
    expect(lot.quantity).toBe(15);
  });

  it('a held lot with no day keeps none, and a second dated buy does not give it one', async () => {
    addLocalHolding({ symbol: 'AMD', quantity: 10, averageBuyPrice: 100 });
    await buy('2026-12-09');
    await buy('2026-10-20');
    const lot = loadLocalHoldings().find((h) => h.symbol === 'AMD')!;
    expect(lot.quantity).toBe(20);
    expect(lot).not.toHaveProperty('purchaseDate');
  });

  it('a new lot takes the typed day', async () => {
    await buy('2026-12-09');
    expect(loadLocalHoldings().find((h) => h.symbol === 'AMD')?.purchaseDate).toBe('2026-12-09');
  });
});

describe('the card words', () => {
  const action = { type: 'log_trade' as const, symbol: 'AMD', side: 'buy' as const, typedShares: 5, typedPrice: 120, typedFee: 9.5, typedDate: '2026-12-09' };

  it('shows a reader\'s date, never the ISO date', () => {
    expect(dayLabel('2026-12-09')).toBe('Wed 9 Dec');
    const text = willRecord(action);
    expect(text).toContain('dated Wed 9 Dec');
    expect(text).not.toContain('2026-12-09');
  });

  it('on a held name with an earlier date, says the top-up keeps that date and that the fee is added to the holding\'s fees', () => {
    const text = willRecord(action, { purchaseDate: '2026-11-03' });
    expect(text).toContain('You already hold AMD from Tue 3 Nov, so that holding keeps its earlier date.');
    expect(text).toContain('added to the fees on this holding');
    expect(text).toContain('dated Wed 9 Dec');
  });

  it('on a held name with no day saved, says the holding still has none', () => {
    const text = willRecord(action, {});
    expect(text).toContain('You already hold AMD with no purchase day saved, so that holding still has none until you add it on Portfolio.');
    expect(text).toContain('dated Wed 9 Dec');
    expect(willRecord(action, null)).not.toContain('no purchase day');
    expect(willRecord({ ...action, typedDate: undefined }, {})).not.toContain('no purchase day');
  });

  it('on a held name with a later date, the typed earlier day is used and no keep-date sentence is shown', () => {
    const text = willRecord(action, { purchaseDate: '2026-12-20' });
    expect(text).toContain('dated Wed 9 Dec');
    expect(text).not.toContain('keeps its earlier date');
  });
});
