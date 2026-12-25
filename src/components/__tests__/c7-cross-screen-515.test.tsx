// @vitest-environment jsdom
/** One saved fractional holding reads the same on its name, Portfolio and Trade Log. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OwnedNotScored } from '@/components/OwnedNotScored';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { TradeLogView } from '@/components/trades/TradeLogView';
import { demoDashboardData } from '@/lib/demo-data';
import { formatCurrency, formatSharePrice, formatShares } from '@/lib/format';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/portfolio', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));
vi.mock('@/lib/request-quote', () => ({ requestTickerLookup: async (symbol: string) => new Response(JSON.stringify({ valid: true, price: 45.23, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD' })) }));
vi.mock('@/lib/request-holding-actions', () => ({ holdingsKey: () => '', requestHoldingActions: async () => ({}) }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));

beforeEach(() => installMemoryStorage());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const quantity = 1.23456;
const averagePrice = 40.06;
const currentPrice = 45.23;
const marketValue = quantity * currentPrice;
const pnl = quantity * (currentPrice - averagePrice);
const gainPct = (currentPrice / averagePrice - 1) * 100;

it.each([['BHP.AX', 'AUD'], ['ZZZZ', 'USD']] as const)('keeps %s shares, cents and gain aligned across three screens', async (symbol, currency) => {
  const shares = formatShares(quantity);
  const price = formatSharePrice(averagePrice, currency);
  const value = formatSharePrice(marketValue, currency);

  const name = render(<OwnedNotScored symbol={symbol} accountLots={[{ quantity, averagePrice }]} />);
  await waitFor(() => expect(name.getByTestId('owned-not-scored').textContent).toContain(`worth ${value}`));
  expect(name.getByTestId('owned-not-scored').textContent).toContain(`${shares} shares at an average of ${price}`);
  expect(name.getByTestId('owned-not-scored').textContent).toContain('+12.9% on your cost');
  name.unmount();

  const holding = {
    id: 'lot-1', symbol, quantity, averagePrice, currentPrice, marketValue, unrealisedPnl: pnl,
    unrealisedPnlPercent: gainPct, portfolioWeight: 100, currency, signalScore: 50,
    scoreDelta: 0, signalStatus: 'no_signal', actionState: 'hold', riskState: 'neutral',
    explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
  } as unknown as PortfolioHolding;
  const data = { ...demoDashboardData, generatedFrom: 'supabase', mode: 'supabase', portfolio: [holding], signals: [], baseCurrency: currency } as DashboardData;
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(String(url).includes('/trades')
    ? { ok: true, logs: [{ id: 'trade-1', symbol, currency, side: 'buy', status: 'undone', source: null, fill_price: averagePrice, notional_value: quantity * averagePrice, cash_delta: -quantity * averagePrice, quantity_delta: quantity, created_at: '2026-12-01T00:00:00Z', undone_at: '2026-12-01T00:00:00Z' }] }
    : { ok: true, plans: [] })));
  const portfolio = render(<PortfolioView data={data} />);
  expect(portfolio.container.querySelector('[data-view="table"] tbody')?.textContent).toContain(shares);
  expect(portfolio.container.querySelector('[data-view="table"] tbody')?.textContent).toContain(value);
  expect(portfolio.container.querySelector('[data-view="table"] tbody')?.textContent).toContain('12.9%');
  portfolio.unmount();

  const log = render(<TradeLogView />);
  await screen.findByText(symbol);
  expect(screen.getByText('Bought')).toBeTruthy();
  expect(log.container.textContent).toContain(`${shares} sh`);
  // The trade log still writes a US price with a bare "$", from its own writer.
  expect(log.container.textContent).toContain(formatCurrency(averagePrice, currency));
});
