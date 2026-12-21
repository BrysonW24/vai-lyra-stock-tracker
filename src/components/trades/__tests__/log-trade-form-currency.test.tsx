// @vitest-environment jsdom
/**
 * The Solo trade form names the trade's currency on the price, the preview and the logged line, and
 * says before the reader confirms what will come off the saved cash after conversion, at which rate
 * and day, or why nothing will. On the REAL local store; only the quote and the rate are stubbed.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LogTradeForm } from '@/components/trades/LogTradeForm';
import { loadLocalTradeLogs } from '@/lib/local-trades';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';

let rate: { audPerUsd: number; rateSession: string } | null = { audPerUsd: 1.5234, rateSession: '2026-12-16' };

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    configurable: true,
  });
  rate = { audPerUsd: 1.5234, rateSession: '2026-12-16' };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (String(url).includes('/api/portfolio/fx')) return rate ? { ok: true, json: async () => rate } : { ok: false, json: async () => ({}) };
    return { ok: true, json: async () => ({ valid: true, price: 100, currency: 'USD' }) };
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const saveCash = (cashAvailable: number) =>
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { cashAvailable, baseCurrency: 'AUD' } });

function fill(symbol: string, shares: string, price: string) {
  fireEvent.change(screen.getByPlaceholderText('e.g. NVDA'), { target: { value: symbol } });
  fireEvent.change(screen.getByPlaceholderText('e.g. 10'), { target: { value: shares } });
  fireEvent.change(screen.getByPlaceholderText('e.g. 120.50'), { target: { value: price } });
}

describe('the trade form, for a US name and cash saved in Australian dollars', () => {
  it('names US$ on the price and the preview, says what comes off the saved cash at which rate and day, and names it in the logged line', async () => {
    saveCash(10_000);
    const onLogged = vi.fn();
    render(<LogTradeForm onLogged={onLogged} />);
    fill('AMD', '10', '100');
    expect(screen.getByText('In US dollars (US$), as AMD trades.')).toBeTruthy();
    expect(screen.getByText(/Cash out/).textContent).toContain('US$1,000.00');
    expect(await screen.findByText(/comes off your saved cash/)).toBeTruthy();
    expect(screen.getByText(/Cash out/).textContent).toContain('A$1,523.40 comes off your saved cash, at 1.5234 AUD per USD (Wed 16 Dec).');
    // Nothing is logged or taken until the reader confirms.
    expect(loadLocalTradeLogs()).toHaveLength(0);
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(10_000);

    fireEvent.click(screen.getByText('Log trade'));
    await waitFor(() => expect(onLogged).toHaveBeenCalled());
    expect(screen.getByRole('status').textContent).toContain('Logged: bought 10 AMD at US$100.00.');
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(8_476.6);
  });

  it('says a sale goes onto the saved cash', async () => {
    saveCash(10_000);
    render(<LogTradeForm />);
    fireEvent.click(screen.getByRole('button', { name: 'Sold' }));
    fill('AMD', '2', '100');
    expect(await screen.findByText(/goes onto your saved cash/)).toBeTruthy();
    expect(screen.getByText(/Cash in/).textContent).toContain('A$304.68 goes onto your saved cash');
  });

  it('says beforehand that nothing comes off when no cash is saved, and keeps that reason on the log', async () => {
    const onLogged = vi.fn();
    render(<LogTradeForm onLogged={onLogged} />);
    fill('AMD', '10', '100');
    expect(await screen.findByText(/Your saved cash will not change, since none is saved in Lyra\./)).toBeTruthy();
    fireEvent.click(screen.getByText('Log trade'));
    await waitFor(() => expect(onLogged).toHaveBeenCalled());
    expect(loadLocalTradeLogs()[0]).toMatchObject({ cash_moved: null, cash_why: 'none is saved in Lyra' });
  });

  it('says beforehand that nothing comes off when no rate can be read, and keeps that reason on the log', async () => {
    saveCash(10_000);
    rate = null;
    const onLogged = vi.fn();
    render(<LogTradeForm onLogged={onLogged} />);
    fill('AMD', '10', '100');
    expect(await screen.findByText(/Your saved cash will not change, since Lyra could not read a USD to AUD rate\./)).toBeTruthy();
    fireEvent.click(screen.getByText('Log trade'));
    await waitFor(() => expect(onLogged).toHaveBeenCalled());
    expect(loadLocalTradeLogs()[0]).toMatchObject({ cash_moved: null, cash_why: 'Lyra could not read a USD to AUD rate' });
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(10_000);
  });

  it('says beforehand when a buy is more than the saved cash', async () => {
    saveCash(500);
    render(<LogTradeForm />);
    fill('AMD', '10', '100');
    expect(await screen.findByText(/That is A\$1,523\.40, more than the cash you have saved in Lyra, so it cannot be logged\./)).toBeTruthy();
  });

  it('says when it cannot tell which currency a name trades in', () => {
    render(<LogTradeForm />);
    fill('VOD.L', '10', '100');
    expect(screen.getByText("Lyra can't tell which currency VOD.L trades in.")).toBeTruthy();
    expect(screen.getByText(/Cash out/).textContent).toContain('1,000.00 (currency not known)');
  });
});
