/**
 * A split takes effect on its EXCHANGE's session day, never the reader's day. A Sydney reader at 00:30 on
 * 10 December is at 08:30 on 9 December in New York: a US split dated 10 December has not happened, so the
 * quantity must not be multiplied. An .AX name follows the Sydney session day.
 */
import { describe, expect, it, vi } from 'vitest';

const actions = (date: string) => ({ currency: 'USD', dividends: [], splits: [{ date, factor: 10, label: '10-for-1' }], readAt: '2026-12-09T13:30:00Z', closes: [] });
let history: Record<string, unknown> = {};
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: async () => history }));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: async () => null }));

import { withSplits } from '@/lib/holding-splits-server';
import type { PortfolioHolding } from '@/types/scanner';

const held = (symbol: string) =>
  ({ symbol, quantity: 10, averagePrice: 100, currentPrice: 100, marketValue: 1000, unrealisedPnl: 0, unrealisedPnlPercent: 0, brokerageFee: 0, purchaseDate: '2020-01-02' }) as unknown as PortfolioHolding;

// 2026-12-09T13:30:00Z = 00:30 Thursday 10 Dec in Sydney = 08:30 Wednesday 9 Dec in New York.
const SYDNEY_MIDNIGHT = Date.parse('2026-12-09T13:30:00Z');

describe('split boundary uses the exchange day', () => {
  it('a US split dated 10 Dec has NOT happened at 08:30 on 9 Dec in New York, though it is 10 Dec in Sydney', async () => {
    history = { NVDA: actions('2026-12-10') };
    const [row] = await withSplits([held('NVDA')], new Set(), SYDNEY_MIDNIGHT);
    // Not applied: the row passes through unchanged (no split note, no NaN value, quantity not multiplied).
    expect(row!.splitNote).toBeUndefined();
    expect(row!.quantity).toBe(10);
    expect(Number.isNaN(row!.marketValue)).toBe(false);
  });

  it('the same US split IS in force once New York reaches 10 Dec and the session has opened', async () => {
    history = { NVDA: actions('2026-12-10') };
    const [row] = await withSplits([held('NVDA')], new Set(), Date.parse('2026-12-10T15:00:00Z'));
    expect(row!.splitNote).toBeTruthy();
  });

  it('an .AX split dated 10 Dec follows the Sydney session day: in force after the ASX open on 10 Dec', async () => {
    history = { 'BHP.AX': actions('2026-12-10') };
    const [row] = await withSplits([held('BHP.AX')], new Set(), Date.parse('2026-12-10T00:30:00Z'));
    expect(row!.splitNote).toBeTruthy();
  });

  it('an .AX split dated 10 Dec has not happened at 00:30 Sydney on 10 Dec, before the ASX opens', async () => {
    history = { 'BHP.AX': actions('2026-12-10') };
    const [row] = await withSplits([held('BHP.AX')], new Set(), SYDNEY_MIDNIGHT);
    expect(row!.splitNote).toBeUndefined();
  });
});
