// @vitest-environment jsdom
/**
 * Two currencies with no exchange rate between them, for a signed-in account: each has its own figures, and a
 * currency whose move or dividends were not read is named, never dropped in silence.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const read = vi.hoisted(() => ({ actions: null as unknown }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/components/portfolio/DividendsPanel', () => ({ DividendsPanel: () => null, useHoldingActions: () => read.actions }));

import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { withPortfolioWeights } from '@/lib/portfolio-totals';

beforeEach(() => { installMemoryStorage(); });
afterEach(cleanup);

const held = (symbol: string, currency: string, marketValue: number) => ({
  id: symbol, symbol, currency, marketValue, quantity: 10, averagePrice: 10, currentPrice: marketValue / 10, unrealisedPnl: marketValue - 100,
  unrealisedPnlPercent: 10, portfolioWeight: Number.NaN, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal', actionState: 'hold',
  suggestedAction: 'Hold', rsi: 50, macdState: 'flat', riskState: 'neutral', explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
}) as unknown as PortfolioHolding;
const book = [held('CBA.AX', 'AUD', 505), held('NVDA', 'USD', 300)];
// The stored scan row of NVDA has no day change: Production gives it as NaN, not known.
const signals = [{ symbol: 'CBA.AX', priceChange1d: 1 }, { symbol: 'NVDA', priceChange1d: Number.NaN }];
const data = { generatedFrom: 'supabase', mode: 'supabase', portfolio: book, signals, fx: null, latestRun: { timeframe: '1h' } } as unknown as DashboardData;
const paid = (currency: string, amount: number) => ({ currency, splits: [], dividends: [{ exDate: new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10), amount }] });

it('names the holding of the currency whose move and dividends were not read', () => {
  read.actions = { 'CBA.AX': paid('AUD', 2), NVDA: null };
  render(<PortfolioView data={data} firstView showDividends />);
  const total = screen.getByRole('region', { name: 'Portfolio total' }).textContent;
  expect(total).toContain('Worth, AUD');
  expect(total).toContain('Worth, USD');
  expect(total).toContain('+A$5');
  expect(total).toContain("The day's move leaves out NVDA.");
  expect(total).toContain('A$20');
  expect(total).toContain('Dividends are on the shares you hold now, without NVDA.');
  expect(total).not.toMatch(/\$0(?![\d,.])/);
});

it('does not say a currency is left out of the total when it has a total of its own', () => {
  read.actions = { 'CBA.AX': paid('AUD', 2), NVDA: paid('USD', 1) };
  // A rate, but no currency saved for the account, so the two are not put together.
  render(<PortfolioView data={{ ...data, fx: { asOf: '23 Dec', usdPer: { AUD: 0.5 } }, baseCurrency: null } as unknown as DashboardData} firstView showDividends />);
  const total = screen.getByRole('region', { name: 'Portfolio total' }).textContent;
  expect(total).toContain('Worth, USD');
  expect(total).not.toContain('Not in this total');
});

it('credits the map to the feeds its prices came from, not always to one', () => {
  read.actions = null;
  const draw = (cba: object) => {
    const book = [{ ...held('CBA.AX', 'AUD', 505), ...cba }, held('NVDA', 'USD', 300)];
    const { container } = render(<PortfolioView data={{ ...data, portfolio: book, fx: { asOf: '23 Dec', usdPer: { AUD: 0.5 } }, baseCurrency: 'AUD' } as unknown as DashboardData} firstView />);
    return container.querySelector('[data-holdings-map]')!.textContent!;
  };
  expect(draw({})).toContain('Prices: Yahoo Finance');
  cleanup();
  // An Australian close read from another feed is named beside Yahoo, as the page's foot names it.
  const two = draw({ priceSource: 'EODHD' });
  expect(two).toContain('Prices: Yahoo Finance and EODHD');
});

it("dates the map's moves as Step by step does, and calls no session open when only one market's is", () => {
  read.actions = null;
  const draw = (nvda: { priceDay?: string; priceFinal?: boolean }) => {
    // The map's sizes come from the prices, so its source line has the prices' own days.
    const days = { 'CBA.AX': { priceBarDay: '2026-12-24', priceFinal: true }, NVDA: { priceBarDay: nvda.priceDay ?? '2026-12-23', priceFinal: true } };
    const book = [{ ...held('CBA.AX', 'AUD', 505), ...days['CBA.AX'] }, { ...held('NVDA', 'USD', 300), ...days.NVDA }];
    const signals = [{ symbol: 'CBA.AX', priceChange1d: 1, priceDay: '2026-12-24', priceFinal: true }, { symbol: 'NVDA', priceChange1d: 2, priceDay: '2026-12-23', priceFinal: false, ...nvda }];
    const { container } = render(<PortfolioView data={{ ...data, portfolio: book, signals, fx: { asOf: '23 Dec', usdPer: { AUD: 0.5 } }, baseCurrency: 'AUD' } as unknown as DashboardData} firstView />);
    return { map: container.querySelector('[data-holdings-map]')!.textContent!, page: container.textContent! };
  };
  const mixed = draw({});
  expect(mixed.page).toContain('What moved your portfolio last session');
  expect(mixed.map).toContain('Sized by how much you hold · last session');
  expect(mixed.map).not.toContain('session open');
  expect(mixed.map).toMatch(/Prices: Yahoo Finance, US (Wednesday|Wed 23 Dec)'s close, ASX (Thursday|Thu 24 Dec)'s close/);
  expect(mixed.page).toMatch(/US (Wednesday|Wed 23 Dec)'s close, ASX (Thursday|Thu 24 Dec)'s close\. Gain is before tax/);
  cleanup();
  const same = draw({ priceDay: '2026-12-24', priceFinal: true });
  expect(same.page).not.toContain('What moved your portfolio last session');
  expect(same.map).toContain('Sized by how much you hold · Thu 24 Dec');
  expect(same.map).toMatch(/Prices: Yahoo Finance, (Thursday|Thu 24 Dec)'s close/);
});

it('prints the same share on the map and on the list under it, with a holding left off the map', () => {
  read.actions = null;
  const usd = (symbol: string, value: number, more: object = {}) => ({ ...held(symbol, 'USD', value), ...more }) as PortfolioHolding;
  const portfolio = withPortfolioWeights([usd('NVDA', 1000), usd('AAPL', 900), usd('KO', 600, { splitCheck: 'failed' })]);
  const { container } = render(<PortfolioView data={{ ...data, portfolio, signals: [] } as unknown as DashboardData} firstView />);
  const map = container.querySelector('[data-holdings-map]')!.textContent!;
  const list = container.querySelector('[data-holdings-list]')!.textContent!;
  for (const share of [40, 36]) {
    expect(map).toContain(`${share}% of yours`);
    expect(list).toMatch(new RegExp(`${share}(\\.0)?%`));
  }
});
