// @vitest-environment jsdom
/** The practice account says what it does not know: a position with no price shows no profit, and an old reading is called one. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('@/lib/account', () => ({ loadAi: () => ({ provider: 'fixture' }) }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
vi.mock('@/components/Insight', () => ({ Insight: () => null }));

import { PaperAccountCharts } from '../PaperAccountCharts';
import { PaperBotView } from '../PaperBotView';
import type { Account } from '../paper-bot-types';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const account: Account = {
  positions: [{ symbol: 'NVDA', quantity: 10, avgEntryPrice: 100, currentPrice: 120, marketValue: 1200, unrealisedPnl: 199, unrealisedPnlPct: 19.9 }],
  totalInvested: 1000, marketValue: 1200, unrealisedPnl: 199, unrealisedPnlPct: 19.9, openPositions: 1, fillCount: 3,
  startingEquity: 5000, equity: 5199, equityCurve: [5000, 5100, 5199], realisedPnl: 40, closedTrades: 2, winRate: 50,
  avgWin: 60, wins: 1, losses: 1, avgLoss: 20, expectancy: 20, dataSource: 'persisted',
};

const STALE = 'Lyra could not read your practice account just now, so these figures are from the last reading and a trade you just made or closed may not show yet.';

describe('a position with no price, in the charts', () => {
  const priced = { symbol: 'NVDA', quantity: 10, avgEntryPrice: 100, currentPrice: 120, marketValue: 1200, unrealisedPnl: 200, unrealisedPnlPct: 20 };
  // What the account sends for a name with no price: valued at entry, so a "profit" of nothing.
  const unpriced = { symbol: 'KESTR', quantity: 4, avgEntryPrice: 50, currentPrice: 50, marketValue: 200, unrealisedPnl: 0, unrealisedPnlPct: 0, priceMissing: true };

  it('shows "No price yet", and no percent, profit or "now" figure worked from the entry price', () => {
    render(<PaperAccountCharts positions={[priced, unpriced]} totalMarketValue={1400} equityCurve={[5000, 5200]} startingEquity={5000} />);
    fireEvent.click(screen.getByRole('button', { name: 'P&L' }));
    const row = document.querySelector('[data-no-price]')!;
    expect(row.textContent).toContain('KESTR');
    expect(row.textContent).toContain('No price yet');
    expect(row.textContent).toContain('entry $50.00');
    expect(row.textContent).toContain('4 shares');
    expect(row.textContent).not.toContain('%');
    expect(row.textContent).not.toContain('now');
    // The priced one beside it is as before.
    const rows = [...document.querySelectorAll('li')].map((li) => li.textContent ?? '');
    expect(rows.find((text) => text.includes('NVDA'))).toContain('+20.00% · +$200');
    expect(rows.find((text) => text.includes('NVDA'))).toContain('now $120.00');
  });
});

describe('a read of the practice account that fails after one has worked', () => {
  it('keeps the last figures and says they are from the last reading, until a read works again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let works = true;
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === '/api/trading/paper-account') return works ? Response.json(account) : new Response(null, { status: 503 });
      if (url === '/api/trading/notifications') return Response.json({ flags: [], channels: [] });
      return new Response(null, { status: 404 });
    }));
    render(<PaperBotView />);
    await screen.findByText('$5,199.00');
    expect(screen.queryByText(STALE)).toBeNull();

    works = false;
    await vi.advanceTimersByTimeAsync(15_000);
    expect((await screen.findByText(STALE)).getAttribute('role')).toBe('status');
    // The last reading is still there to read.
    expect(screen.getByText('$5,199.00')).toBeTruthy();

    works = true;
    await vi.advanceTimersByTimeAsync(15_000);
    await waitFor(() => expect(screen.queryByText(STALE)).toBeNull());
  });

  it('says the same when the read cannot be made at all', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let works = true;
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === '/api/trading/paper-account') {
        if (!works) throw new TypeError('fetch failed');
        return Response.json(account);
      }
      if (url === '/api/trading/notifications') return Response.json({ flags: [], channels: [] });
      return new Response(null, { status: 404 });
    }));
    render(<PaperBotView />);
    await screen.findByText('$5,199.00');
    works = false;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await screen.findByText(STALE)).toBeTruthy();
  });
});

describe('a practice account left open in a hidden tab', () => {
  const show = (state: 'visible' | 'hidden') => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    fireEvent(document, new Event('visibilitychange'));
  };
  afterEach(() => {
    Reflect.deleteProperty(document, 'visibilityState');
  });

  it('asks for nothing while hidden, and once when it is looked at again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let asked = 0;
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      if (String(input) === '/api/trading/paper-account') {
        asked += 1;
        return Response.json(account);
      }
      return Response.json({ flags: [], channels: [] });
    }));
    render(<PaperBotView />);
    await screen.findByText('$5,199.00');
    expect(asked).toBe(1);

    show('hidden');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toBe(1);
    show('visible');
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toBe(2);
    // A quick look away misses no turn, so coming back asks for nothing extra.
    show('hidden');
    show('visible');
    expect(asked).toBe(2);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(asked).toBe(3);
  });
});

describe('a sign-in that ends while the account is open', () => {
  it('keeps the reader\'s own figures and says they are signed out, until they are signed in again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const starting: Account = { ...account, positions: [], openPositions: 0, closedTrades: 0, fillCount: 0, marketValue: 0, equity: 5000, equityCurve: [5000], currency: 'USD', signedOut: true };
    let signedIn = true;
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      if (String(input) === '/api/trading/paper-account') return Response.json(signedIn ? account : starting);
      return Response.json({ flags: [], channels: [] });
    }));
    render(<PaperBotView />);
    await screen.findByText('$5,199.00');
    expect(screen.queryByText('You are signed out.')).toBeNull();

    signedIn = false;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await screen.findByText('You are signed out.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    expect(screen.getByText('$5,199.00')).toBeTruthy();
    expect(screen.queryByText('No pretend trades yet')).toBeNull();

    signedIn = true;
    await vi.advanceTimersByTimeAsync(15_000);
    await waitFor(() => expect(screen.queryByText('You are signed out.')).toBeNull());
  });
});
