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
  expect(total).toContain('Worth now, AUD');
  expect(total).toContain('Worth now, USD');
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
  expect(total).toContain('Worth now, USD');
  expect(total).not.toContain('Not in this total');
});

it("says each move on the map is from its own day, and calls no session open, when only one market's is", () => {
  read.actions = null;
  const both = [{ symbol: 'CBA.AX', priceChange1d: 1, priceDay: '2026-12-24', priceFinal: true }, { symbol: 'NVDA', priceChange1d: 2, priceDay: '2026-12-23', priceFinal: false }];
  const draw = (nvda: object) => {
    render(<PortfolioView data={{ ...data, signals: [both[0], { ...both[1], ...nvda }], fx: { asOf: '23 Dec', usdPer: { AUD: 0.5 } }, baseCurrency: 'AUD' } as unknown as DashboardData} firstView />);
    return document.querySelector('[data-holdings-map]')!.textContent!;
  };
  const mixed = draw({});
  expect(mixed).toContain('Each move is from its own latest day');
  expect(mixed).not.toContain('session open');
  cleanup();
  const same = draw({ priceDay: '2026-12-24', priceFinal: true });
  expect(same).toContain('Thu 24 Dec');
  expect(same).toContain('Thu close');
  expect(same).not.toContain('Each move is from its own latest day');
});
