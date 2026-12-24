// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradeJournal } from '@/components/trades/TradeJournal';

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = url === '/api/signals' ? { ok: true, signal: { score: 64, status: 'watchlist_setup' } } : { ok: true, account: false, owner: null, reasons: [] };
      return new Response(JSON.stringify(body));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the journal on a device', () => {
  it('saves the reason with the reading and shows both back', async () => {
    render(<TradeJournal trades={[{ id: 'local-1', symbol: 'NVDA', created_at: new Date().toISOString() }]} />);
    fireEvent.change(await screen.findByLabelText('Your reason for the NVDA trade'), { target: { value: 'Pullback to my level' } });
    fireEvent.click(screen.getByText('Save'));
    expect(await screen.findByText('Pullback to my level')).toBeTruthy();
    expect(screen.getByText('Engine when you wrote it: score 64, watchlist setup.')).toBeTruthy();
    // Nothing to report before 30 days, and Solo's page says where the log is kept.
    expect(screen.queryByText(/days on:/)).toBeNull();
    expect(screen.queryByText(/Saved on this device only/)).toBeNull();
  });

  it('shows how the price moved once 30 days have passed', async () => {
    const old = new Date(Date.now() - 40 * 86_400_000).toISOString();
    render(<TradeJournal trades={[{ id: 'local-old', symbol: 'NVDA', created_at: old }]} />);
    fireEvent.change(await screen.findByLabelText('Your reason for the NVDA trade'), { target: { value: 'Pullback to my level' } });
    fireEvent.click(screen.getByText('Save'));
    expect(await screen.findByText(/^30 days on: .*90 days on: not there yet\.$/)).toBeTruthy();
    // No day was given, so the count is from when it was logged, and it says that.
    expect(screen.getByText(/Days are counted from when you logged it\./)).toBeTruthy();
  });

  it('counts from the day the reader gave, with nothing said about logging', async () => {
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    render(<TradeJournal trades={[{ id: 'local-old', symbol: 'NVDA', created_at: ago(1), traded_on: ago(40).slice(0, 10) }]} />);
    fireEvent.change(await screen.findByLabelText('Your reason for the NVDA trade'), { target: { value: 'Pullback to my level' } });
    fireEvent.click(screen.getByText('Save'));
    expect(await screen.findByText(/^30 days on: .*90 days on: not there yet\.$/)).toBeTruthy();
    expect(screen.queryByText(/logged it/)).toBeNull();
  });

  it('says whose closes the result is from once there is one, and not when no price was read', async () => {
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
    const ago = Array.from({ length: 50 }, (_, i) => 50 - i);
    const answer = (series: unknown) => async (url: string) =>
      new Response(JSON.stringify(url === '/api/trades/prices' ? { ok: true, series } : { ok: true, account: false, owner: null, reasons: [] }));
    const log = async (id: string) => {
      render(<TradeJournal trades={[{ id, symbol: 'NVDA', created_at: `${day(40)}T15:00:00Z` }]} />);
      fireEvent.change(await screen.findByLabelText('Your reason for the NVDA trade'), { target: { value: 'Pullback to my level' } });
      fireEvent.click(screen.getByText('Save'));
    };
    vi.stubGlobal('fetch', answer({ dates: ago.map(day), closes: ago.map((n) => 200 - n) }));
    await log('local-a');
    expect(await screen.findByText('From Yahoo Finance daily closes')).toBeTruthy();
    cleanup();
    vi.stubGlobal('fetch', answer(null));
    await log('local-b');
    expect(await screen.findByText(/^30 days on: no price\./)).toBeTruthy();
    expect(screen.queryByText('From Yahoo Finance daily closes')).toBeNull();
  });

  it('tells a signed-in reader when a reason stays on the device', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, account: false, owner: 'reader-1', reasons: [] })));
    render(<TradeJournal trades={[{ id: 'local-1', symbol: 'NVDA', created_at: new Date().toISOString() }]} />);
    expect(await screen.findByText('Saved on this device only.')).toBeTruthy();
  });
});

describe('the journal keeps tickers out of web addresses', () => {
  it('asks for the reading and the closes with the ticker in the body', async () => {
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString();
    render(<TradeJournal trades={[{ id: 'local-old', symbol: 'AVGO', created_at: day(40) }, { id: 'local-new', symbol: 'NVDA', created_at: day(0) }]} />);
    for (const symbol of ['AVGO', 'NVDA']) {
      fireEvent.change(await screen.findByLabelText(`Your reason for the ${symbol} trade`), { target: { value: `Why ${symbol}` } });
      fireEvent.click(screen.getAllByText('Save')[0]);
      await screen.findByText(`Why ${symbol}`);
    }
    const calls = vi.mocked(fetch).mock.calls as unknown as [string, RequestInit?][];
    await waitFor(() => expect(calls.some(([url]) => url === '/api/trades/prices')).toBe(true));
    expect(calls.map(([url]) => url).filter((url) => /AVGO|NVDA/.test(url))).toEqual([]);
    for (const path of ['/api/signals', '/api/trades/prices']) {
      const sent = calls.find(([url]) => url === path)?.[1];
      expect(sent?.method).toBe('POST');
      expect(String(sent?.body)).toMatch(/"symbol":"(AVGO|NVDA)"/);
    }
  });
});
