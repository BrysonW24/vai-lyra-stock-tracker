// @vitest-environment jsdom
/**
 * An opened holding, in the two shapes Production serves: a visitor on Look around, whose trades are kept on this
 * device, and an account. A visitor has no account log, and /api/trades refuses them, so they were told it could not
 * be read. An account's own refusal must still say so, and must never show the log this device keeps.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/components/portfolio/PortfolioFrame', () => ({ PortfolioFrame: () => null }));
vi.mock('@/lib/use-solo-quotes', () => {
  const quotes = {};
  return { useSoloQuotes: () => quotes };
});
vi.mock('@/lib/use-split-history', () => {
  const read = () => ({ splits: [] });
  return { useSplitHistory: () => read };
});

const base = { generatedFrom: 'supabase', mode: 'supabase', portfolio: [], signals: [], latestRun: { timeframe: '1h' } };
const visitor = { ...base, lookAround: true } as unknown as DashboardData;
const held = (extra: Record<string, unknown> = {}) => ({
  id: 'lot-bhp', symbol: 'BHP.AX', quantity: 10, averagePrice: 40, currentPrice: 50, marketValue: 500, unrealisedPnl: 100,
  unrealisedPnlPercent: 25, portfolioWeight: 100, signalScore: null, scoreDelta: null, signalStatus: 'no_signal', scanned: false,
  actionState: 'hold', macdState: 'flat', riskState: 'neutral', currency: 'AUD', priceAsOf: '2026-12-23T05:10:00Z', priceSessionDate: '2026-12-23',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] }, ...extra,
});
const account = (extra: Record<string, unknown> = {}) => ({ ...base, portfolio: [held(extra)] }) as unknown as DashboardData;
const bought = {
  id: 'local-1', symbol: 'BHP.AX', side: 'buy', notional_value: 405, quantity_delta: 10, fill_price: 40.5, cash_delta: -405,
  status: 'applied', source: null, created_at: '2026-11-03T02:00:00Z', undone_at: null, currency: 'AUD', traded_on: '2026-11-03',
};
const asked: string[] = [];

beforeEach(() => {
  asked.length = 0;
  installMemoryStorage();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 639px)', addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(String(url));
    // What Production answers with no session.
    if (String(url) === '/api/trades') return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), { status: 401 });
    return new Response(JSON.stringify(String(url) === '/api/holdings/actions' ? { actions: {} } : { ok: true, account: false, owner: null, plans: [] }));
  });
  window.history.replaceState(null, '', '/portfolio');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open() {
  fireEvent.click(await screen.findByRole('button', { name: 'BHP.AX details' }));
  return document.querySelector('[data-holding-page="BHP.AX"]') as HTMLElement;
}

describe("a visitor's own holding on Look around", () => {
  beforeEach(() => void saveLocalHoldings([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5, purchaseDate: '2026-11-03' }]));

  it('says no trades are logged, never that the log could not be read, and asks no account for one', async () => {
    render(<PortfolioView data={visitor} />);
    const page = await open();
    await waitFor(() => expect(page.textContent).toContain('None logged'));
    expect(page.textContent).not.toMatch(/could not read your trade log|Trade log unavailable/);
    expect(asked).not.toContain('/api/trades');
  });

  it('shows the trades logged on this device', async () => {
    window.localStorage.setItem('lyra.trades.logs', JSON.stringify([bought]));
    render(<PortfolioView data={visitor} />);
    const page = await open();
    await waitFor(() => expect(page.textContent).toContain('1 logged'));
    expect(page.textContent).toContain('Bought 10 at A$40.50');
  });
});

describe("an account's holding", () => {
  it('still says its log could not be read when it was refused, and never shows the one on this device', async () => {
    window.localStorage.setItem('lyra.trades.logs', JSON.stringify([bought]));
    render(<PortfolioView data={account()} />);
    const page = await open();
    await waitFor(() => expect(page.textContent).toContain('Trade log unavailable'));
    expect(page.textContent).not.toContain('Bought 10');
  });

  it("outside the scan, shows its day's move when its price carried one, and none when it did not", async () => {
    render(<PortfolioView data={account({ dayChangePct: 0.4 })} />);
    expect((await open()).textContent).toContain('(+0.4%)');
    cleanup();
    render(<PortfolioView data={account({ dayChangePct: null })} />);
    const page = await open();
    expect(page.textContent).toContain('(+25.0%) since you bought');
    expect(page.textContent).not.toMatch(/0\.[04]%/);
  });
});
