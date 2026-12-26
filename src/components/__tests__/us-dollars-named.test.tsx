// @vitest-environment jsdom
/** A US figure names its dollars on Home, in the trade log and on a stock's month of prices: a bare "$" can be read as either. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { demoMarketContext } from '@/lib/market-context';
import type { DashboardData } from '@/types/scanner';
import { bareDollars } from '../../../tests/setup/bare-dollars';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('@/lib/use-solo-quotes', () => {
  const quotes = {};
  return { useSoloQuotes: () => quotes };
});

import { SimpleBook } from '@/components/simple/SimpleBook';
import { SimpleMoved } from '@/components/simple/SimpleMoved';
import { TradeLogView } from '@/components/trades/TradeLogView';
import { PriceLine } from '@/components/visual/SharedVisuals';

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 503 }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("names a US-dollar book's total and what moved it on Home", () => {
  const holding = (symbol: string, marketValue: number, dayChangePct: number) => ({
    ...demoDashboardData.portfolio[0]!, id: symbol, symbol, quantity: 1000, currentPrice: marketValue / 1000, marketValue, scanned: false, currency: 'USD', dayChangePct,
  });
  const data = {
    ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', signals: [], watchlist: [], unavailable: false, baseCurrency: 'USD', fx: null,
    portfolio: [holding('NVDA', 1_482_400, 2), holding('AMD', 980_000, -2)],
  } as unknown as DashboardData;
  const { container } = render(<><SimpleBook data={data} market={demoMarketContext} /><SimpleMoved data={data} /></>);
  expect(container.textContent).toContain('US$2,462,400');
  // 1,482,400 after a 2% rise: 29,067 of it is the day's.
  expect(container.textContent).toContain('+US$29,067');
  expect(bareDollars(container)).toEqual([]);
});

it('names a US trade logged against Australian cash, in its row and in Undo', async () => {
  const trade = {
    id: 'local-1', symbol: 'NVDA', side: 'buy', notional_value: 2404, quantity_delta: 20, fill_price: 120.2, cash_delta: -2404, status: 'applied', source: 'form',
    created_at: '2026-12-08T03:00:00Z', undone_at: null, currency: 'USD', traded_on: '2026-12-08', cash_moved: -3711.78, cash_currency: 'AUD', fx_rate: 1.544, fx_session: '2026-12-08',
  };
  window.localStorage.setItem('lyra.trades.logs', JSON.stringify([trade]));
  render(<TradeLogView solo />);
  await waitFor(() => expect(document.body.textContent).toContain('US$2,404'));
  expect(document.body.textContent).toContain('at US$120.20');
  expect(document.body.textContent).toContain('A$3,711.78 of your cash');
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(screen.getByRole('dialog', { name: 'Undo this trade?' }).textContent).toContain('US$120.20');
  expect(bareDollars(document.body)).toEqual([]);
});

it.each([[180, 187], [1382.4, 1482.4]])('gives the prices beside the month chart their own room, from %f to %f', (from, to) => {
  const { container } = render(<PriceLine currency="USD" points={[{ date: '1 Dec', value: from }, { date: '11 Dec', value: to }]} />);
  const words = [...container.querySelectorAll('svg text[x="0"]')].map((tick) => tick.textContent!);
  expect(words).toHaveLength(3);
  // 13px letters and figures take up to 8 each. The lines and the first day start past the longest.
  const room = Math.max(...words.map((each) => each.length)) * 8;
  for (const line of container.querySelectorAll('svg line')) expect(Number(line.getAttribute('x1'))).toBeGreaterThan(room);
  expect(Number(container.querySelector('svg path')!.getAttribute('d')!.split(' ')[1])).toBeGreaterThan(room);
  expect(bareDollars(container)).toEqual([]);
});
