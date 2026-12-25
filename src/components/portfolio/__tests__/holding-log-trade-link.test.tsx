// @vitest-environment jsdom
/**
 * "Log a trade" on an opened holding, for an account. Each test follows the link: it opens the holding on Portfolio,
 * taps Log a trade, and reads what the trade log then shows. Before this an account had no way to log a trade from a
 * holding: only a device-kept book had the button.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { TradeLogView } from '@/components/trades/TradeLogView';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/lib/use-solo-quotes', () => {
  const quotes = {};
  return { useSoloQuotes: () => quotes };
});
vi.mock('@/lib/use-split-history', () => {
  const read = () => ({ splits: [] });
  return { useSplitHistory: () => read };
});

// The shape Production returns: one row for each purchase, with the account's own id. Made-up figures.
const holding = {
  id: 'lot-nvda', symbol: 'NVDA', quantity: 20, averagePrice: 100, currentPrice: 120, marketValue: 2400, unrealisedPnl: 400,
  unrealisedPnlPercent: 20, portfolioWeight: 25, signalScore: 55, scoreDelta: -16, signalStatus: 'no_signal',
  actionState: 'hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD', brokerageFee: 0,
  purchaseDate: '2024-03-01', notes: null,
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
};
const amd = { ...holding, id: 'lot-amd', symbol: 'AMD', quantity: 7, averagePrice: 150, portfolioWeight: 75 };
const book = {
  generatedFrom: 'supabase', mode: 'supabase', portfolio: [holding, amd],
  signals: [{ symbol: 'NVDA', companyName: 'NVIDIA', priceChange1d: 2, sample: false }], latestRun: { timeframe: '1h' },
} as unknown as DashboardData;

let phone = true;
beforeEach(() => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  window.sessionStorage.clear();
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
  vi.stubGlobal('localStorage', storage);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  phone = true;
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query === '(max-width: 639px)', addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(
    String(url) === '/api/trades' ? { ok: true, logs: [] }
      : String(url) === '/api/holdings/actions' ? { actions: {} }
      : { ok: true, account: false, owner: null, plans: [], reasons: [] },
  )));
  window.history.replaceState(null, '', '/portfolio');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.history.replaceState(null, '', '/');
});

/** Open one holding on Portfolio, tap its Log a trade, and draw the page that link opens. */
function tapLog(symbol: string) {
  render(<PortfolioView data={book} />);
  fireEvent.click(screen.getAllByRole('button', { name: `${symbol} details` })[0]!);
  const opened = document.querySelector(`[data-holding-page="${symbol}"]`) as HTMLElement | null;
  const link = within(opened ?? document.body).getByRole('link', { name: `Log a trade in ${symbol}` });
  fireEvent.click(link);
  const address = link.getAttribute('href')!;
  cleanup();
  // What a person holds is their own: it is never in the address.
  expect(address).toBe('/trades');
  window.history.replaceState(null, '', address);
  render(<TradeLogView />);
}
const ticker = async () => (within(await screen.findByRole('dialog', { name: 'Log a trade' })).getByLabelText(/^Ticker/) as HTMLInputElement).value;

describe('Log a trade on an opened holding, for an account', () => {
  it('opens the trade log with its form on that holding, on a phone', async () => {
    tapLog('NVDA');
    expect(await ticker()).toBe('NVDA');
  });

  it('opens it on the other holding when that is the one tapped', async () => {
    tapLog('AMD');
    expect(await ticker()).toBe('AMD');
  });

  it('does the same from a holding opened in place on a wider screen', async () => {
    phone = false;
    tapLog('NVDA');
    expect(await ticker()).toBe('NVDA');
  });
});
