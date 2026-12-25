// @vitest-environment jsdom
/**
 * /trades for a visitor on Look around, in the shape Production serves one: mode 'supabase', lookAround
 * true, an empty portfolio, and an account log that refuses anyone not signed in. Their trades are kept on
 * their device, so the page reads them there and offers Log a trade; it does not ask them to sign in.
 */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const book = vi.hoisted(() => ({ data: null as unknown as DashboardData }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => book.data }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

import TradesPage from '@/app/trades/page';

const asked = () => vi.mocked(fetch).mock.calls.map(([url]) => String(url));
const served = (extra: Partial<DashboardData>): DashboardData => ({ ...demoDashboardData, mode: 'supabase', signals: [], tickers: [], portfolio: [], watchlist: [], ...extra });
// A made-up company, bought on the device.
const trade = {
  id: 'local-1', symbol: 'KESTR', side: 'buy', notional_value: 1000, quantity_delta: 10, fill_price: 100, cash_delta: -1000,
  status: 'applied', source: 'form', created_at: '2026-12-08T03:00:00Z', undone_at: null, currency: 'USD',
};

beforeEach(() => {
  installMemoryStorage();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  // The account's log, as it answers anyone who is not signed in.
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/trades') return new Response(JSON.stringify({ ok: false, error: 'Sign in to view your trade log.', logs: [] }), { status: 401 });
    return new Response(JSON.stringify({ ok: true, reasons: [] }), { status: 200 });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('/trades for a visitor on Look around', () => {
  it('with nothing logged: offers Log a trade, and never says Sign in', async () => {
    book.data = served({ lookAround: true });
    render(await TradesPage());
    expect(await screen.findByText('No trades logged yet.')).toBeTruthy();
    expect(screen.getByText('Log a buy or a sell to keep your record.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log a trade' })).toBeTruthy();
    expect(screen.queryByText(/Sign in/)).toBeNull();
    expect(asked()).not.toContain('/api/trades');
  });

  it('shows the trade kept on this device', async () => {
    window.localStorage.setItem('lyra.trades.logs', JSON.stringify([trade]));
    book.data = served({ lookAround: true });
    render(await TradesPage());
    expect(await screen.findByRole('button', { name: /^BUY KESTR 10 shares at US\$100\.00/ })).toBeTruthy();
    expect(screen.getByText('Bought')).toBeTruthy();
    expect(asked()).not.toContain('/api/trades');
  });

  it('an account is unchanged: its own log is asked, and a trade on the device is not shown for it', async () => {
    window.localStorage.setItem('lyra.trades.logs', JSON.stringify([trade]));
    book.data = served({});
    render(await TradesPage());
    await waitFor(() => expect(asked()).toContain('/api/trades'));
    expect(await screen.findByText(/Sign in to see your trade log/)).toBeTruthy();
    expect(screen.queryByText(/KESTR/)).toBeNull();
  });
});
