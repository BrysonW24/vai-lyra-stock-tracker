// @vitest-environment jsdom
/**
 * A retired name's letters can still return a price - another security's. ANSS is retired by hand,
 * so this holds with no database.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { NextRequest } from 'next/server';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) }, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { base_currency: 'USD' }, error: null }) }) }) }), rpc }),
  createSupabaseServiceClient: () => null,
}));

import { POST as lookup } from '@/app/api/ticker-lookup/route';
import { POST as logTrade } from '@/app/api/trades/route';
import { MetricStrip } from '@/components/MetricStrip';
import { cacheSet } from '@/lib/cache';
import { demoDashboardData } from '@/lib/demo-data';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { addLocalTradeLog, loadLocalTradeLogs } from '@/lib/local-trades';
import { lookupMarketQuote } from '@/lib/market/quote';
import { bookTotals } from '@/lib/portfolio-totals';
import { NOT_COVERED } from '@/lib/request-quote';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import type { SignalRow } from '@/types/scanner';

const yahoo: string[] = [];
const post = (url: string, body: unknown) => new NextRequest(`http://localhost${url}`, { method: 'POST', body: JSON.stringify(body) });
const NONE: SignalRow[] = [];

beforeEach(() => {
  yahoo.length = 0;
  rpc.mockReset();
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
  // The browser's requests go to the real lookup route; the source would answer for any letters.
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/ticker-lookup') return lookup(post(url, JSON.parse(String(init?.body))));
    if (url === '/api/holdings/actions') return Response.json({ actions: {} });
    yahoo.push(url);
    return Response.json({ chart: { result: [{ meta: { symbol: 'ANSS', regularMarketPrice: 42, currency: 'USD' } }] } });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('a retired name', () => {
  it('is refused by the lookup without asking the source, even with a quote still cached', async () => {
    await cacheSet('quote:ANSS', { valid: true, symbol: 'ANSS', price: 42 }, 60);
    expect(await lookupMarketQuote('anss')).toMatchObject({ valid: false, retired: true, price: null, error: NOT_COVERED });
    const answer = await (await lookup(post('/api/ticker-lookup', { symbol: 'ANSS' }))).json();
    expect(answer).toMatchObject({ retired: true, price: null, error: NOT_COVERED });
    expect(yahoo).toEqual([]);
  });

  it('shows as not priced in a Solo book, and stays out of the total', async () => {
    saveLocalHoldings([{ symbol: 'ANSS', quantity: 5, averageBuyPrice: 300 }]);
    const { result } = renderHook(() => useSoloQuotes(NONE));
    await waitFor(() => expect(result.current.ANSS).toBeDefined());
    const [row] = buildLocalPortfolioHoldings(loadLocalHoldings(), NONE, result.current);
    expect(row).toMatchObject({ retired: true, quantity: 5, currentPrice: Number.NaN, marketValue: Number.NaN, suggestedAction: 'No longer covered' });
    expect(bookTotals([row!])).toMatchObject({ value: 0, note: 'Not in this total: 1 holding not priced: ANSS' });
    expect(yahoo).toEqual([]);
  });

  it('is not named the winner on the home tiles', () => {
    const rows = buildLocalPortfolioHoldings(
      [{ symbol: 'ANSS', quantity: 5, averageBuyPrice: 300 }, { symbol: 'KEPT', quantity: 1, averageBuyPrice: 10 }],
      NONE,
      { ANSS: { currency: null, retired: true }, KEPT: { price: 12, currency: 'USD' } },
    );
    const html = renderToStaticMarkup(createElement(MetricStrip, { data: { ...demoDashboardData, portfolio: rows } }));
    const winner = html.slice(html.indexOf('>Winner<'), html.indexOf('>Winner<') + 600);
    expect(winner).toContain('KEPT');
    expect(winner).not.toContain('ANSS');
  });

  it('as the only holding leaves the tiles saying not priced, never that there are none', () => {
    const tiles = (portfolio: ReturnType<typeof buildLocalPortfolioHoldings>) => {
      const html = renderToStaticMarkup(createElement(MetricStrip, { data: { ...demoDashboardData, portfolio } }));
      // Each tile face: from its label to the end of its caption.
      return ['Largest', 'Winner'].map((label) => html.slice(html.indexOf(`>${label}<`)).split('</p>').slice(0, 3).join('</p>'));
    };
    const only = buildLocalPortfolioHoldings([{ symbol: 'ANSS', quantity: 5, averageBuyPrice: 300 }], NONE, { ANSS: { currency: null, retired: true } });
    for (const tile of tiles(only)) {
      expect(tile).toContain('Not priced');
      expect(tile).not.toContain('No holdings');
    }
    for (const tile of tiles([])) expect(tile).toContain('No holdings');
    // A priced holding saved with no cost has nothing to rank, and is not a 0% winner.
    const free = buildLocalPortfolioHoldings([{ symbol: 'KEPT', quantity: 1, averageBuyPrice: 0 }], NONE, { KEPT: { price: 12, currency: 'USD' } });
    const [largest, winner] = tiles(free);
    expect(largest).toContain('KEPT');
    expect(winner).toContain('No cost saved');
  });

  it('is not logged as a trade in Solo, and says why', async () => {
    const onRefused = vi.fn();
    expect(await addLocalTradeLog({ side: 'buy', symbol: 'ANSS', notional: 1000, onRefused })).toBeNull();
    expect(onRefused).toHaveBeenCalledWith(NOT_COVERED);
    expect(loadLocalTradeLogs()).toEqual([]);
    expect(loadLocalHoldings()).toEqual([]);
  });

  it('is not logged as a trade on an account, and says why', async () => {
    const response = await logTrade(post('/api/trades', { side: 'buy', symbol: 'ANSS', notional: 1000 }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, error: NOT_COVERED });
    expect(rpc).not.toHaveBeenCalled();
    expect(yahoo).toEqual([]);
  });
});
