// @vitest-environment jsdom
/**
 * A US holding in a book whose total is in Australian dollars. Every US figure on Portfolio says US$: a bare "$" beside
 * an A$ total can be taken for either. The figures are as long as a real book's.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock('@/lib/use-solo-quotes', () => {
  const quotes = {};
  return { useSoloQuotes: () => quotes };
});

import { PortfolioView } from '@/components/portfolio/PortfolioView';

const held = (symbol: string, currency: string, quantity: number, averagePrice: number, currentPrice: number) => ({
  id: symbol, symbol, currency, quantity, averagePrice, currentPrice, marketValue: quantity * currentPrice,
  unrealisedPnl: quantity * (currentPrice - averagePrice), unrealisedPnlPercent: (currentPrice / averagePrice - 1) * 100,
  portfolioWeight: Number.NaN, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal', actionState: 'hold', suggestedAction: 'Hold',
  rsi: 50, macdState: 'flat', riskState: 'neutral', explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
});
const data = {
  generatedFrom: 'supabase', mode: 'supabase', baseCurrency: 'AUD', fx: { asOf: '23 Dec', usdPer: { AUD: 0.5 } }, latestRun: { timeframe: '1h' },
  portfolio: [held('CBA.AX', 'AUD', 1000, 100, 505), held('NVDA', 'USD', 1000, 1234.56, 1482.4)],
  signals: [{ symbol: 'CBA.AX', priceChange1d: 1 }, { symbol: 'NVDA', companyName: 'NVIDIA', priceChange1d: 2 }],
} as unknown as DashboardData;

/** Every separate piece of text on the page, and every name a screen reader hears, that has a "$" with no country. */
function bareDollars(root: HTMLElement): string[] {
  const said: string[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) said.push(walk.currentNode.nodeValue ?? '');
  for (const each of root.querySelectorAll('[aria-label], [title]')) said.push(each.getAttribute('aria-label') ?? '', each.getAttribute('title') ?? '');
  return said.filter((words) => /(?<!US|A)\$\s?\d/.test(words));
}

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(String(url) === '/api/trades'
    ? { ok: true, logs: [{ id: 't1', symbol: 'NVDA', side: 'buy', quantity_delta: 1000, fill_price: 1234.56, status: 'applied', created_at: '2026-12-10T01:00:00Z', traded_on: '2026-12-09', currency: 'USD' }] }
    : { ok: true, account: false, owner: null, plans: [], actions: {} })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('names the dollars of a US row, its cost, its value and its trades beside an A$ total', async () => {
  const { container } = render(<PortfolioView data={data} />);
  const area = container.querySelector('[data-holding-trades="NVDA"]')!.parentElement as HTMLElement;
  if (area.hidden) fireEvent.click(screen.getByRole('button', { name: 'NVDA details' }));
  await waitFor(() => expect(area.textContent).toContain('Bought 1,000 at US$1,234.56'));

  // One row, one currency: what it cost, what was paid, what it is worth and the gain.
  for (const figure of ['US$1,234.56', 'US$1,234,560', '+US$247,840']) expect(area.textContent).toContain(figure);
  expect(container.querySelector('[data-view="table"] tbody')!.textContent).toContain('US$1,482,400.00');
  // The total is the two together, in Australian dollars.
  expect(screen.getByRole('region', { name: 'Portfolio total' }).textContent).toContain('A$3,469,800');
  expect(bareDollars(container)).toEqual([]);
});

it('says the same on the short first view', () => {
  const { container } = render(<PortfolioView data={data} firstView />);
  expect(container.querySelector('[data-holdings-list]')!.textContent).toContain('US$1,482,400');
  expect(bareDollars(container)).toEqual([]);
});
