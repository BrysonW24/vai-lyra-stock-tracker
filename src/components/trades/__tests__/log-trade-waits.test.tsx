// @vitest-environment jsdom
/**
 * Walk of live 0.458.0: when the preview already said a buy was more than the saved cash "so it
 * cannot be logged", Log trade still looked ready. It now waits (aria-disabled, still focusable) and
 * points to that line as its reason, and a tap logs nothing. The store keeps its own refusal. No saved
 * cash, or no rate to read, still logs as before. On the REAL local store; only the quote and rate are stubbed.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { LogTradeForm } from '@/components/trades/LogTradeForm';
import { addLocalHolding } from '@/lib/local-portfolio';
import { addLocalTradeLog, loadLocalTradeLogs } from '@/lib/local-trades';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';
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

let rate: { audPerUsd: number; rateSession: string } | null;

beforeEach(() => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
  vi.stubGlobal('localStorage', storage);
  rate = { audPerUsd: 1.5234, rateSession: '2026-12-16' };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const path = String(url);
    if (path.includes('/api/portfolio/fx')) return rate ? new Response(JSON.stringify(rate)) : new Response('{}', { status: 503 });
    if (path.includes('/api/ticker-lookup')) return new Response(JSON.stringify({ valid: true, price: 100, currency: 'USD' }));
    if (path === '/api/trades') return new Response(JSON.stringify({ ok: true, logs: [] }));
    return new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [], actions: {} }));
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const saveCash = (cashAvailable: number) =>
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { cashAvailable, baseCurrency: 'AUD' } });

function fill(scope: HTMLElement, shares: string, price: string, symbol?: string) {
  const area = within(scope);
  if (symbol) fireEvent.change(area.getByPlaceholderText('e.g. NVDA'), { target: { value: symbol } });
  fireEvent.change(area.getByPlaceholderText('e.g. 10'), { target: { value: shares } });
  fireEvent.change(area.getByPlaceholderText('e.g. 120.50'), { target: { value: price } });
}

/** A button that waits: still in the tab order, marked, and named by the line that says why. */
function expectWaitsOn(button: HTMLElement, reason: RegExp) {
  expect((button as HTMLButtonElement).disabled).toBe(false);
  expect(button.getAttribute('aria-disabled')).toBe('true');
  const why = document.getElementById(button.getAttribute('aria-describedby') ?? '');
  expect(why?.textContent).toMatch(reason);
  button.focus();
  expect(document.activeElement).toBe(button);
}

const OVER = /more than the cash you have saved in Lyra, so it cannot be logged\./;

describe('Log trade waits when the preview says the buy is more than the saved cash', () => {
  it('waits, says why, and a tap or Enter logs nothing and takes no cash', async () => {
    saveCash(500);
    const onLogged = vi.fn();
    const { container } = render(<LogTradeForm onLogged={onLogged} />);
    fill(container, '10', '100', 'AMD');
    await screen.findByText(OVER);
    const button = screen.getByRole('button', { name: 'Log trade' });
    expectWaitsOn(button, OVER);
    fireEvent.click(button);
    fireEvent.submit(container.querySelector('form')!);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onLogged).not.toHaveBeenCalled();
    expect(loadLocalTradeLogs()).toHaveLength(0);
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(500);
  });

  it('is ready again once the buy fits the saved cash', async () => {
    saveCash(500);
    const onLogged = vi.fn();
    const { container } = render(<LogTradeForm onLogged={onLogged} />);
    fill(container, '10', '100', 'AMD');
    await screen.findByText(OVER);
    fill(container, '2', '100');
    await screen.findByText(/comes off your saved cash/);
    const button = screen.getByRole('button', { name: 'Log trade' });
    expect(button.getAttribute('aria-disabled')).toBeNull();
    expect(button.getAttribute('aria-describedby')).toBeNull();
    fireEvent.click(button);
    await waitFor(() => expect(onLogged).toHaveBeenCalled());
  });

  it('keeps the refusal inside the save, for a tap before the preview has read the cash', async () => {
    saveCash(500);
    const refused = vi.fn();
    const log = await addLocalTradeLog({ side: 'buy', symbol: 'AMD', notional: 1000, shares: 10, price: 100, source: 'form', onRefused: refused });
    expect(log).toBeNull();
    expect(refused).toHaveBeenCalled();
    expect(loadLocalTradeLogs()).toHaveLength(0);
  });
});

describe('a missing rate or no saved cash does not hold a trade back', () => {
  it('no saved cash: ready, and it logs', async () => {
    const onLogged = vi.fn();
    const { container } = render(<LogTradeForm onLogged={onLogged} />);
    fill(container, '10', '100', 'AMD');
    await screen.findByText(/since none is saved in Lyra/);
    const button = screen.getByRole('button', { name: 'Log trade' });
    expect(button.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(button);
    await waitFor(() => expect(onLogged).toHaveBeenCalled());
  });

  it('no rate to read: ready, and it logs', async () => {
    saveCash(500);
    rate = null;
    const onLogged = vi.fn();
    const { container } = render(<LogTradeForm onLogged={onLogged} />);
    fill(container, '10', '100', 'AMD');
    await screen.findByText(/could not read a USD to AUD rate/);
    const button = screen.getByRole('button', { name: 'Log trade' });
    expect(button.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(button);
    await waitFor(() => expect(onLogged).toHaveBeenCalled());
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(500);
  });
});

describe('the sheet opened from Portfolio', () => {
  it('waits on the same line for a buy over the saved cash, and logs nothing', async () => {
    saveCash(500);
    addLocalHolding({ symbol: 'NVDA', quantity: 5, averageBuyPrice: 100 });
    const solo = { portfolio: [], signals: [], mode: 'solo', generatedFrom: 'demo', latestRun: { timeframe: '1h' } } as unknown as DashboardData;
    const { container } = render(<PortfolioView data={solo} />);
    await waitFor(() => expect(container.querySelector('[data-holding-trades="NVDA"]')).toBeTruthy());
    const area = container.querySelector('[data-holding-trades="NVDA"]')!.parentElement as HTMLElement;
    if (area.hidden) fireEvent.click(screen.getByRole('button', { name: 'NVDA details' }));
    fireEvent.click(within(area).getByRole('button', { name: 'Log a trade in NVDA' }));
    const sheet = await screen.findByRole('dialog', { name: 'Log a trade' });
    fill(sheet, '10', '100');
    await within(sheet).findByText(OVER);
    const button = within(sheet).getByRole('button', { name: 'Log trade' });
    expectWaitsOn(button, OVER);
    fireEvent.click(button);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadLocalTradeLogs()).toHaveLength(0);
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(500);
  });
});
