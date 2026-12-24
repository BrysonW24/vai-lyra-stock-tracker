// @vitest-environment jsdom
/**
 * "Edit" on an opened holding opens that holding's form. Each test follows the link: it opens the holding on
 * Portfolio, takes the address its Edit link carries, and reads what the holdings page shows at that address.
 * Before this the link was /holdings, the whole list, and the person had to find the name and tap Edit again.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HoldingsEditor } from '@/components/portfolio/HoldingsEditor';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { addLocalHolding } from '@/lib/local-portfolio';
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

// The shape Production returns: one row for each purchase, with the account's own id.
const holding = {
  id: 'lot-nvda', symbol: 'NVDA', quantity: 20, averagePrice: 100, currentPrice: 120, marketValue: 2400, unrealisedPnl: 400,
  unrealisedPnlPercent: 20, portfolioWeight: 25, signalScore: 55, scoreDelta: -16, signalStatus: 'no_signal',
  actionState: 'hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD', brokerageFee: 0,
  purchaseDate: '2024-03-01', notes: null,
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
};
const amd = { ...holding, id: 'lot-amd', symbol: 'AMD', quantity: 7, averagePrice: 150, portfolioWeight: 75 };
const book = (portfolio: unknown[] = [holding, amd]) => ({
  generatedFrom: 'supabase', mode: 'supabase', portfolio,
  signals: [{ symbol: 'NVDA', companyName: 'NVIDIA', priceChange1d: 2, sample: false }], latestRun: { timeframe: '1h' },
}) as unknown as DashboardData;
const solo = { portfolio: [], signals: [], mode: 'solo', generatedFrom: 'demo', latestRun: { timeframe: '1h' } } as unknown as DashboardData;

let phone = true;
beforeEach(() => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
  vi.stubGlobal('localStorage', storage);
  phone = true;
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query === '(max-width: 639px)', addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(
    String(url) === '/api/trades' ? { ok: true, logs: [] }
      : String(url) === '/api/holdings/actions' ? { actions: {} }
      : { ok: true, account: false, owner: null, plans: [] },
  )));
  window.history.replaceState(null, '', '/portfolio');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

/** Open one holding on Portfolio and hand back the address its Edit link carries. */
function editAddressOf(data: DashboardData, symbol: string): string {
  render(<PortfolioView data={data} />);
  // A name bought more than once is a row for each purchase: any of them opens the name.
  fireEvent.click(screen.getAllByRole('button', { name: `${symbol} details` })[0]!);
  const opened = document.querySelector(`[data-holding-page="${symbol}"]`) as HTMLElement | null;
  const link = opened
    ? within(opened).getByRole('link', { name: `Edit ${symbol}` })
    : screen.getByRole('link', { name: 'Edit' });
  const address = link.getAttribute('href')!;
  cleanup();
  return address;
}

/** Go where the link goes and draw the holdings page there. */
function follow(address: string, data: DashboardData) {
  window.history.replaceState(null, '', address);
  render(<HoldingsEditor data={data} />);
}

const box = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement;

describe('Edit on an opened holding', () => {
  it('opens that holding with its saved figures, for an account on a phone', async () => {
    follow(editAddressOf(book(), 'NVDA'), book());
    expect(await screen.findByRole('heading', { name: 'Edit NVDA' })).toBeTruthy();
    expect(box(/quantity/i).value).toBe('20');
    expect(box(/average buy price/i).value).toBe('100');
    // The list is not what opened.
    expect(screen.queryByRole('button', { name: 'Add holding' })).toBeNull();
  });

  it('opens the other holding when that is the one tapped', async () => {
    follow(editAddressOf(book(), 'AMD'), book());
    expect(await screen.findByRole('heading', { name: 'Edit AMD' })).toBeTruthy();
    expect(box(/quantity/i).value).toBe('7');
    expect(box(/average buy price/i).value).toBe('150');
  });

  it('does the same from a holding opened in place on a wider screen', async () => {
    phone = false;
    follow(editAddressOf(book(), 'NVDA'), book());
    expect(await screen.findByRole('heading', { name: 'Edit NVDA' })).toBeTruthy();
    expect(box(/quantity/i).value).toBe('20');
  });

  it('does the same for a holding kept on this device', async () => {
    addLocalHolding({ symbol: 'NVDA', quantity: 5, averageBuyPrice: 100 });
    addLocalHolding({ symbol: 'AMD', quantity: 3, averageBuyPrice: 150 });
    follow(editAddressOf(solo, 'AMD'), solo);
    expect(await screen.findByRole('heading', { name: 'Edit AMD' })).toBeTruthy();
    expect(box(/quantity/i).value).toBe('3');
  });

  it('keeps the purchase date that is saved, and opens no extra boxes', async () => {
    follow(editAddressOf(book(), 'NVDA'), book());
    await screen.findByRole('heading', { name: 'Edit NVDA' });
    expect(screen.getByRole('button', { name: 'More' }).getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(box(/purchase date/i).value).toBe('2024-03-01');
  });
});

describe('an address the holdings page cannot honour', () => {
  it('shows the list for a name bought more than once, where the list itself offers no Edit', async () => {
    const twice = [holding, { ...holding, id: 'lot-nvda-2', quantity: 4 }, amd];
    follow(editAddressOf(book(twice), 'NVDA'), book(twice));
    expect(await screen.findByRole('button', { name: 'Add holding' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Edit NVDA' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
  });

  it.each(['/holdings?edit=TSLA', '/holdings?edit=', '/holdings?edit=%3Cscript%3E', '/holdings?edit=NVDA&edit=AMD&date='])('shows the list at %s', async (address) => {
    follow(address, book([amd]));
    expect(await screen.findByRole('button', { name: 'Add holding' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /^Edit / })).toBeNull();
  });
});
