// @vitest-environment jsdom
/**
 * A visitor on Look around can keep their own holdings on this device. No scan carries those names and no
 * account holds them, so Portfolio reads their prices itself, as Solo does. Before, they stayed unpriced:
 * no value, no gain and nothing to set beside an index fund.
 */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const lookups: Array<{ symbol: string; answer: (body: unknown) => void }> = [];
const counted = vi.hoisted(() => ({ rows: [] as string[] }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
// The comparison beside an index fund is given the holdings: keep what it was given.
vi.mock('@/components/portfolio/PortfolioFrame', () => ({
  PortfolioFrame: ({ holdings }: { holdings: PortfolioHolding[] }) => {
    counted.rows = holdings.map((held) => `${held.symbol} ${held.marketValue}`);
    return null;
  },
}));
// The price lookup answers only when the test says so.
vi.mock('@/lib/request-quote', () => ({
  NOT_COVERED: 'Lyra no longer covers this name.',
  requestTickerLookup: (symbol: string) => new Promise((resolve) => lookups.push({ symbol, answer: (body) => resolve(new Response(JSON.stringify(body))) })),
}));
vi.mock('@/lib/request-holding-actions', () => ({
  holdingsKey: (held: Array<{ symbol: string }>) => held.map((h) => h.symbol).join(','),
  requestHoldingActions: async () => ({ 'BHP.AX': { currency: 'AUD', splits: [], dividends: [] }, 'RIO.AX': { currency: 'AUD', splits: [], dividends: [] } }),
}));

const sample = {
  symbol: 'NVDA', quantity: 8, averagePrice: 100, currentPrice: 120, marketValue: 960, unrealisedPnl: 160,
  unrealisedPnlPercent: 20, portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal',
  actionState: 'hold', suggestedAction: 'Hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
} as unknown as PortfolioHolding;
const tour = { generatedFrom: 'demo', mode: 'demo', portfolio: [sample], signals: [], latestRun: { timeframe: '1h' } } as unknown as DashboardData;
const account = { ...tour, generatedFrom: 'supabase', mode: 'supabase' } as unknown as DashboardData;
/** What Production serves on Look around: real market data, no holdings, and the mark that says who is reading. */
const visitor = { ...account, portfolio: [], lookAround: true } as unknown as DashboardData;
const OWN = [{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5, purchaseDate: '2026-11-03' }];

beforeEach(() => {
  lookups.length = 0;
  counted.rows = [];
  installMemoryStorage();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [] })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a book kept on this device during Look around', () => {
  it('is priced, valued and handed to the comparison beside an index fund', async () => {
    saveLocalHoldings(OWN);
    render(<PortfolioView data={tour} />);
    const total = screen.getByRole('region', { name: 'Portfolio total' });
    await waitFor(() => expect(lookups.map((asked) => asked.symbol)).toEqual(['BHP.AX']));
    // While the price is read it says so, with the cost as entered: never a zero, never "not priced".
    await waitFor(() => expect(total.textContent).toContain('Reading prices'));
    expect(total.textContent).toContain('BHP.AX: A$405.00');
    expect(document.body.textContent).not.toMatch(/not priced/i);

    await act(async () => {
      lookups.forEach((asked) => asked.answer({ valid: true, price: 77.3, currency: 'AUD' }));
    });
    await waitFor(() => expect(total.textContent).toContain('A$773'));
    expect(document.body.textContent).not.toContain('Reading prices');
    await waitFor(() => expect(counted.rows).toEqual(['BHP.AX 773']));
  });

  it('on Production, where Look around reads the real market, shows and prices the holdings kept here', async () => {
    // A share of its own: a price is remembered for a minute, so BHP.AX is not asked for a second time.
    saveLocalHoldings([{ ...OWN[0]!, symbol: 'RIO.AX' }]);
    render(<PortfolioView data={visitor} />);
    await screen.findAllByText('RIO.AX');
    expect(screen.queryByText('No holdings yet.')).toBeNull();
    await waitFor(() => expect(lookups.map((lookup) => lookup.symbol)).toContain('RIO.AX'));
    await act(async () => lookups.forEach(({ answer }) => answer({ valid: true, price: 77.3, currency: 'AUD' })));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Portfolio total' }).textContent).toContain('A$773'));
  });

  it('on Production, a visitor with nothing kept here is told so, and a holding kept next appears at once', async () => {
    render(<PortfolioView data={visitor} />);
    expect(await screen.findByText('No holdings yet.')).toBeTruthy();
    expect(lookups).toEqual([]);
    await act(async () => {
      saveLocalHoldings(OWN);
    });
    expect((await screen.findAllByText('BHP.AX')).length).toBeGreaterThan(0);
    expect(screen.queryByText('No holdings yet.')).toBeNull();
  });

  it('asks for no price while the sample book is the one shown', async () => {
    render(<PortfolioView data={tour} />);
    await screen.findAllByText('NVDA');
    await act(async () => {});
    expect(lookups).toEqual([]);
  });

  it('never shows an account with no holdings the ones kept on this device', async () => {
    saveLocalHoldings(OWN);
    render(<PortfolioView data={{ ...account, portfolio: [] }} />);
    expect(await screen.findByText('No holdings yet.')).toBeTruthy();
    expect(screen.queryByText('BHP.AX')).toBeNull();
    expect(lookups).toEqual([]);
  });

  it('asks for no price for an account, whose book the scan and the account already price', async () => {
    saveLocalHoldings(OWN);
    render(<PortfolioView data={account} />);
    await screen.findAllByText('NVDA');
    await act(async () => {});
    expect(lookups).toEqual([]);
    expect(screen.queryByText('BHP.AX')).toBeNull();
  });
});
