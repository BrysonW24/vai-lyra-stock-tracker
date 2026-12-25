// @vitest-environment jsdom
/** Portfolio's return for a reader who holds nothing now: made-up sales, drawn by the same card a holding's is. */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoldEverything } from '@/components/portfolio/SoldEverything';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const series = { dates: ['2026-01-02', '2026-12-04'], closes: [100, 120] };
const parcel = {
  symbol: 'TST1', currency: 'USD', shares: 10, sharesToday: 10, boughtOn: '2026-01-05', cost: 1000, soldOn: '2026-06-01', worth: 1250, atAverage: true,
  tax: { twelveMonthsOn: '2027-01-05', heldOverTwelveMonths: false, taxYear: '2025-26' },
};
const none = { currency: 'USD', dividends: [], splits: [], readAt: '2026-12-04T00:00:00Z', closes: {} };
let sold: { status: number; body: unknown };
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 0)); });
const row = () => screen.queryByText('How your book is split');

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/portfolio/sold') return new Response(JSON.stringify(sold.body), { status: sold.status });
    if (url === '/api/portfolio/sales') return new Response(JSON.stringify({ ok: true, sales: [] }));
    if (url !== '/api/holdings/actions') return new Response(JSON.stringify({ audPerUsd: 1.5, rateSession: '2026-12-04', indices: { USD: series, AUD: null } }));
    const { symbols } = JSON.parse(String(init?.body)) as { symbols: string[] };
    return new Response(JSON.stringify({ actions: Object.fromEntries(symbols.map((symbol) => [symbol, none])) }));
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a book with nothing in it now', () => {
  it('has its return on the shares sold, in the card and row a holding’s is in', async () => {
    sold = { status: 200, body: { ok: true, sold: { parcels: [parcel], leftOut: [], kept: {} } } };
    render(<SoldEverything account salesKept base="USD" />);
    expect(await screen.findByText('Return on shares you sold')).toBeTruthy();
    expect(screen.getByText('Look closer')).toBeTruthy();
    expect(row()).toBeTruthy();
    // 250 made on 1,000 paid.
    expect(document.querySelector('[data-held-and-sold="figure"]')?.textContent).toContain('+25.0%');
    // Nothing is held, so nothing is split and nothing is said of shares held.
    expect(screen.queryByText('By name')).toBeNull();
    expect(screen.queryByText('Only the shares you still hold')).toBeNull();
  });

  it('has no card when no sale is saved', async () => {
    sold = { status: 200, body: { ok: true, sold: { parcels: [], leftOut: [], kept: {} } } };
    const { container } = render(<SoldEverything account salesKept base="USD" />);
    await settle();
    expect(container.innerHTML).toBe('');
  });

  it('says so when the sales could not be read, which is not the same as none', async () => {
    sold = { status: 503, body: { ok: false } };
    render(<SoldEverything account salesKept base="USD" />);
    expect(await screen.findByText(/^Your saved sales could not be read/)).toBeTruthy();
    expect(document.querySelector('[data-held-and-sold]')?.textContent).not.toMatch(/%/);
  });

  it('counts the sales in this device’s own log, and asks no account for them', async () => {
    const before = { symbol: 'TST1', quantity: 10, averageBuyPrice: 100, purchaseDate: '2026-01-05' };
    localStorage.setItem('lyra.trades.logs', JSON.stringify([{
      id: 'a', symbol: 'TST1', side: 'sell', notional_value: 1250, quantity_delta: -10, fill_price: 125, cash_delta: 1250, status: 'applied', source: 'chat',
      created_at: '2026-06-01T03:00:00Z', undone_at: null, currency: 'USD', traded_on: '2026-06-01', holding_before: before, holding_after: null,
    }]));
    render(<SoldEverything account={false} salesKept={false} base="USD" />);
    expect(await screen.findByText('Return on shares you sold')).toBeTruthy();
    expect(document.querySelector('[data-held-and-sold="figure"]')?.textContent).toContain('+25.0%');
    expect(vi.mocked(fetch).mock.calls.some(([url]) => url === '/api/portfolio/sold')).toBe(false);
  });
});
