// @vitest-environment jsdom
/**
 * portfolio-holding.html: an opened holding carries its money moves, its own trades, Open SYM and (on
 * Solo) Log a trade with the ticker filled in. Undo stays on the trade log.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { tradeWords } from '@/components/trades/useTradeLogs';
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
  /** The opened area's label and value lines, in order. */
  const lines = (area: HTMLElement) => [...area.querySelectorAll('p')]
    .filter((el) => el.children.length === 2 && el.textContent && /^(Today|Since you bought|You hold|Average price|Paid)/.test(el.textContent))
    .map((el) => `${el.children[0].textContent}: ${el.children[1].textContent}`);
  const one = (data: DashboardData) => opened(render(<PortfolioView data={data} />).container, 'NVDA');
  const withHolding = (extra: Record<string, unknown>, more: unknown[] = []) =>
    ({ ...account, portfolio: [{ ...holding, ...extra }, ...more] }) as unknown as DashboardData;

  it('adds only what the head lacks: the two moves in dollars, then shares, average price and paid', () => {
    const area = one(account);
    // 1,200 after a 2% day: 1,200 - 1,200 / 1.02 = 23.53.
    expect(lines(area)).toEqual(['Today: +US$24', 'Since you bought: +US$200', 'You hold: 10 shares', 'Average price: US$100.00', 'Paid: US$1,000']);
    // The head carries both percents, the worth and the share of the book: none of them again here.
    expect(area.textContent).not.toMatch(/%|Worth|Share of your book/);
  });

  it('says in words when a figure cannot be worked out, never $0', () => {
    const area = one(withHolding({ currentPrice: Number.NaN, marketValue: Number.NaN, unrealisedPnl: Number.NaN, averagePrice: 0 }));
    expect(lines(area)).toEqual(['Today: Not priced yet', 'Since you bought: No cost saved', 'You hold: 10 shares', 'Average price: No cost saved', 'Paid: No cost saved']);
    expect(area.textContent).not.toContain('$0');
  });

  it("uses the holding's own currency, and a plain number when the currency is unknown", () => {
    expect(lines(one(withHolding({ currency: 'GBP' })))).toContain('Paid: £1,000');
    cleanup();
    const unknown = lines(one(withHolding({ currency: 'unknown' })));
    expect(unknown).toContain('Paid: 1,000');
    expect(unknown).toContain('Average price: 100');
    expect(unknown.join(' ')).not.toContain('$');
  });

  it('prices a trade in pence as currency unknown, never as pounds', () => {
    expect(tradeWords({ ...trade('t9', 'VOD.L'), currency: 'GBp' } as Parameters<typeof tradeWords>[0])).toBe('Bought 10 at 100.00 (currency unknown)');
    expect(tradeWords({ ...trade('t9', 'VOD.L'), currency: 'GBP' } as Parameters<typeof tradeWords>[0])).toBe('Bought 10 at £100.00');
  });

  it('says the average is this lot only when an account holds the name in more than one lot', () => {
    const { container } = render(<PortfolioView data={withHolding({ id: 'lot-1' }, [{ ...holding, id: 'lot-2', quantity: 4, averagePrice: 90 }])} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'NVDA details' })[0]);
    const area = container.querySelector('[data-holding-trades="NVDA"]')!.parentElement as HTMLElement;
    expect(area.querySelector('[data-lot-words]')?.textContent).toBe('This lot only, one of 2 lots of NVDA.');
  });

  it("lists only this holding's trades, newest first, with undone ones marked, and links to the trade log", async () => {
    const { container } = render(<PortfolioView data={account} />);
    opened(container, 'NVDA');
    const trades = container.querySelector('[data-holding-trades="NVDA"]') as HTMLElement;
    await waitFor(() => expect(trades.textContent).toContain('1 logged, 1 undone'));
    expect(trades.textContent).toContain('Bought 10 at US$100.00');
    expect(trades.textContent).toContain('Bought 2 at US$100.00, undone');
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

  it('opens the name page from a quiet button, capped in width, and offers no device-only Log a trade', () => {
    const { container } = render(<PortfolioView data={account} />);
    const area = opened(container, 'NVDA');
    const open = within(area).getByRole('link', { name: 'Open NVDA' });
    expect(open.getAttribute('href')).toBe('/tickers/NVDA');
    // The walk of 17 Dec: Open NVDA and Add holding were both gradient primaries, and Open stretched across the card at 1280.
    expect(open.className).not.toContain('--lyra-brand-gradient');
    expect(open.className.split(/\s+/)).toEqual(expect.arrayContaining(['border-line-strong', 'min-h-11', 'md:max-w-[320px]']));
    expect(within(area).queryByRole('button', { name: 'Log a trade in NVDA' })).toBeNull();
  });
});

describe('an opened holding the scan does not carry', () => {
  it('offers no Open on a wide screen either, and says why in its place', () => {
    const { container } = render(<PortfolioView data={{ ...account, signals: [] } as unknown as DashboardData} />);
    const area = opened(container, 'NVDA');
    expect(within(area).queryByRole('link', { name: 'Open NVDA' })).toBeNull();
    expect(area.querySelector('a[href="/tickers/NVDA"]')).toBeNull();
    expect(within(area).getByText('Lyra does not scan NVDA yet, so it has no score to open.')).toBeTruthy();
  });
});

describe('an opened holding on Solo', () => {
  const lotWords = (container: HTMLElement) => container.querySelector('[data-lot-words]')?.textContent;

  it('says the average covers every share, with no count, when shares were typed in before the logged buys', async () => {
    addLocalHolding({ symbol: 'NVDA', quantity: 25, averageBuyPrice: 100 });
    window.localStorage.setItem('lyra.trades.logs', JSON.stringify([
      { ...trade('local-1', 'NVDA'), created_at: '2026-12-10T01:00:00Z' },
      { ...trade('local-2', 'NVDA', { quantity_delta: 5 }), created_at: '2026-12-11T01:00:00Z' },
      { ...trade('local-3', 'NVDA', { status: 'undone' }), created_at: '2026-12-12T01:00:00Z' },
    ]));
    const { container } = render(<PortfolioView data={solo} />);
    await waitFor(() => expect(lotWords(container)).toBe('The average covers every share you hold.'));
  });

  it('says the same, with no count, after the name was sold out and bought again', async () => {
    addLocalHolding({ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100 });
    window.localStorage.setItem('lyra.trades.logs', JSON.stringify([
      { ...trade('local-1', 'NVDA'), created_at: '2026-12-08T01:00:00Z' },
      { ...trade('local-2', 'NVDA', { side: 'sell', quantity_delta: -10 }), created_at: '2026-12-09T01:00:00Z' },
      { ...trade('local-3', 'NVDA', { quantity_delta: 4 }), created_at: '2026-12-10T01:00:00Z' },
      { ...trade('local-4', 'NVDA', { quantity_delta: 6 }), created_at: '2026-12-11T01:00:00Z' },
    ]));
    const { container } = render(<PortfolioView data={solo} />);
    await waitFor(() => expect(lotWords(container)).toBe('The average covers every share you hold.'));
  });

  it('says nothing about the average with a single logged buy', async () => {
    addLocalHolding({ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100 });
    window.localStorage.setItem('lyra.trades.logs', JSON.stringify([trade('local-1', 'NVDA')]));
    const { container } = render(<PortfolioView data={solo} />);
    await waitFor(() => expect(container.querySelector('[data-holding-trades="NVDA"]')?.textContent).toContain('1 logged'));
    expect(lotWords(container)).toBeUndefined();
  });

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
