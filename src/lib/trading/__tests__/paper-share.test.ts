import { describe, expect, it, vi } from 'vitest';
import { emptyPaperAccountSummary, type PaperAccountSummary } from '../paper-account-store';
import { practiceRoom, shareOfAccount } from '../paper-money';

vi.mock('@/lib/cache', async (original) => ({ ...(await original<typeof import('@/lib/cache')>()), cached: (_key: string, _seconds: number, read: () => unknown) => read() }));
vi.mock('@/lib/fx', async (original) => ({ ...(await original<typeof import('@/lib/fx')>()), fxRate: async (from: string, to: string) => ({ rate: 1.5, from, to, session: '2026-12-23' }) }));

type Position = PaperAccountSummary['positions'][number];
const position = (symbol: string, marketValue: number, over: Partial<Position> = {}) => ({ symbol, quantity: 10, avgEntryPrice: 1, currentPrice: 1, marketValue, unrealisedPnl: 0, unrealisedPnlPct: 0, ...over }) as Position;
/** A$10,000 in all, with these holdings inside it. */
const account = (positions: Position[] = [], over: Partial<PaperAccountSummary> = {}): PaperAccountSummary => ({
  ...emptyPaperAccountSummary(), currency: 'AUD', equity: 10_000, marketValue: positions.reduce((sum, held) => sum + held.marketValue, 0), positions, ...over,
});
const share = async (summary: PaperAccountSummary, symbol = 'NVDA', notional = 1000) => shareOfAccount((await practiceRoom(summary, symbol))!, notional);

describe('how much of the practice account a share would be', () => {
  it("counts the buy in the account's own currency", async () => {
    expect(await share(account())).toBeCloseTo(15, 6);
    expect(await share(account(), 'BHP.AX')).toBeCloseTo(10, 6);
  });

  it('adds what is already held of that share, and no other', async () => {
    expect(await share(account([position('NVDA', 700), position('AMD', 2000)]))).toBeCloseTo(22, 6);
  });

  it.each([
    ['a holding has no price', account([position('AMD', 2000, { priceMissing: true })])],
    ['a holding has no exchange rate', account([position('AMD', 2000, { notCounted: true })], { notCounted: ['AMD'] })],
    ['a sale has no exchange rate', account([], { notCounted: ['AMD'] })],
    ['the account names no currency', account([], { currency: undefined })],
    ['nothing is left in it', account([], { equity: 0 })],
  ])('is not known when %s', async (_what, summary) => {
    expect(await share(summary)).toBeNull();
  });
});
