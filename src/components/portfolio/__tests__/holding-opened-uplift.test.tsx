// @vitest-environment jsdom
/**
 * portfolio-holding.html: an opened holding carries its money moves, its own trades, Open SYM and (on
 * Solo) Log a trade with the ticker filled in. Undo stays on the trade log.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { addLocalHolding } from '@/lib/local-portfolio';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/lib/use-solo-quotes', () => {
  const quotes = {};
  return { useSoloQuotes: () => quotes };
});
vi.mock('@/lib/use-split-history', () => {
  const read = () => ({ splits: [] });
  return { useSplitHistory: () => read };
});

const holding = {
  symbol: 'NVDA', quantity: 10, averagePrice: 100, currentPrice: 120, marketValue: 1200, unrealisedPnl: 200,
  unrealisedPnlPercent: 20, portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal',
  actionState: 'hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
};
const signal = { symbol: 'NVDA', companyName: 'NVIDIA', priceChange1d: 2, sample: false };
const account = { generatedFrom: 'supabase', mode: 'supabase', portfolio: [holding], signals: [signal], latestRun: { timeframe: '1h' } } as unknown as DashboardData;
const solo = { portfolio: [], signals: [], mode: 'solo', generatedFrom: 'demo', latestRun: { timeframe: '1h' } } as unknown as DashboardData;

const trade = (id: string, symbol: string, extra: Record<string, unknown> = {}) => ({
  id, symbol, side: 'buy', quantity_delta: 10, fill_price: 100, status: 'applied', created_at: '2026-12-10T01:00:00Z',
  traded_on: '2026-12-09', currency: 'USD', ...extra,
});

let tradesReply: () => Response;
beforeEach(() => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
  vi.stubGlobal('localStorage', storage);
  tradesReply = () => new Response(JSON.stringify({ ok: true, logs: [trade('t1', 'NVDA'), trade('t2', 'AMD'), trade('t3', 'NVDA', { status: 'undone', quantity_delta: 2 })] }));
  vi.stubGlobal('fetch', async (url: string) =>
    String(url) === '/api/trades' ? tradesReply() : new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [], actions: {} })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Taps the row open, as the reader does, and returns its opened area. */
const opened = (container: HTMLElement, symbol: string) => {
  const area = container.querySelector(`[data-holding-trades="${symbol}"]`)!.parentElement as HTMLElement;
  if (area.hidden) fireEvent.click(screen.getByRole('button', { name: `${symbol} details` }));
  return area;
};

describe('an opened holding on an account', () => {
  it('adds the money moves the row head lacks: today and since you bought, in money and percent', () => {
    const { container } = render(<PortfolioView data={account} />);
    const area = opened(container, 'NVDA');
    // 1,200 after a 2% day: 1,200 - 1,200 / 1.02 = 23.53.
    expect(area.textContent).toContain('Today+$24 (+2.0%)');
    expect(area.textContent).toContain('Since you bought+$200 (+20.0%)');
  });

  it("lists only this holding's trades, newest first, with undone ones marked, and links to the trade log", async () => {
    const { container } = render(<PortfolioView data={account} />);
    opened(container, 'NVDA');
    const trades = container.querySelector('[data-holding-trades="NVDA"]') as HTMLElement;
    await waitFor(() => expect(trades.textContent).toContain('1 logged, 1 undone'));
    expect(trades.textContent).toContain('Bought 10 at $100.00');
    expect(trades.textContent).toContain('Bought 2 at $100.00, undone');
    expect(trades.textContent).not.toContain('AMD');
    expect(within(trades).getByRole('link', { name: 'Trade log' }).getAttribute('href')).toBe('/trades');
  });

  it('says the trade log is unavailable when it cannot be read, never "None logged"', async () => {
    tradesReply = () => new Response(JSON.stringify({ ok: false, error: 'boom' }), { status: 500 });
    const { container } = render(<PortfolioView data={account} />);
    const trades = container.querySelector('[data-holding-trades="NVDA"]') as HTMLElement;
    await waitFor(() => expect(trades.textContent).toContain('Trade log unavailable'));
    expect(trades.textContent).not.toContain('None logged');
  });

  it('opens the name page from one primary button, and offers no device-only Log a trade', () => {
    const { container } = render(<PortfolioView data={account} />);
    const area = opened(container, 'NVDA');
    expect(within(area).getByRole('link', { name: 'Open NVDA' }).getAttribute('href')).toBe('/tickers/NVDA');
    expect(within(area).queryByRole('button', { name: 'Log a trade in NVDA' })).toBeNull();
  });
});

describe('an opened holding on Solo', () => {
  it('logs a trade in that holding from a sheet with the ticker filled in', async () => {
    addLocalHolding({ symbol: 'NVDA', quantity: 5, averageBuyPrice: 100 });
    const { container } = render(<PortfolioView data={solo} />);
    await waitFor(() => expect(container.querySelector('[data-holding-trades="NVDA"]')).toBeTruthy());
    expect(container.querySelector('[data-holding-trades="NVDA"]')!.textContent).toContain('None logged');
    fireEvent.click(within(opened(container, 'NVDA')).getByRole('button', { name: 'Log a trade in NVDA' }));
    const sheet = await screen.findByRole('dialog', { name: 'Log a trade' });
    expect((within(sheet).getByLabelText(/Ticker/i) as HTMLInputElement).value).toBe('NVDA');
  });
});
