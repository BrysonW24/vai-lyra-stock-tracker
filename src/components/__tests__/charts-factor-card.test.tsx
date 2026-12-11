// @vitest-environment jsdom
/**
 * The Charts page's factor cards show a score and its change ("72 +5"). A change means nothing
 * without the two reads it compares, and a tooltip or a screen-reader-only copy does not reach a
 * sighted reader on a phone. These tests render the card and the page and look for the words as
 * ordinary visible text, printed once.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/charts', useSearchParams: () => new URLSearchParams() }));
// The page with accounts: a row is a daily read or a stored hourly scan, by its own scoredOn.
vi.mock('@/lib/supabase/client', async (original) => ({ ...(await original<typeof import('@/lib/supabase/client')>()), isSupabaseConfigured: () => true }));
// The other tabs are the macro chart pack; only the Portfolio tab holds the factor cards.
vi.mock('@/components/charts/ChartsTabs', () => ({ ChartsTabs: ({ portfolio }: { portfolio: ReactNode }) => <div>{portfolio}</div> }));

import { ChartsView, FactorCard } from '@/components/charts/ChartsView';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';

const base = demoDashboardData.signals[0];
const row = (over: Partial<SignalRow>): SignalRow => ({ ...base, ...over });

afterEach(cleanup);

/** The words are on screen once: not hidden from sight, not hidden from a screen reader, not doubled. */
function shownOnce(words: string) {
  const found = screen.getAllByText(words);
  expect(found).toHaveLength(1);
  const el = found[0];
  expect(el.className).not.toContain('sr-only');
  expect(el.closest('[aria-hidden="true"]')).toBeNull();
  expect(el.className).toContain('text-[12px]');
  return el;
}

describe('a factor card on the Charts page', () => {
  it('prints "up 5 since the previous trading day" under the figure for a daily read', () => {
    render(<FactorCard signal={row({ symbol: 'AAA', score: 72, scoreDelta: 5, scoredOn: 'daily' })} solo={false} />);
    expect(screen.getByText('72 +5')).toBeTruthy();
    shownOnce('up 5 since the previous trading day');
  });

  it('prints "since the last scan" only for a row that kept the stored hourly scan', () => {
    render(<FactorCard signal={row({ symbol: 'AAA', score: 40, scoreDelta: -8, scoredOn: undefined })} solo={false} />);
    shownOnce('down 8 since the last scan');
  });

  it('never says "scan" in Solo', () => {
    render(<FactorCard signal={row({ symbol: 'AAA', score: 55, scoreDelta: 0, scoredOn: undefined })} solo />);
    shownOnce('unchanged since the previous trading day');
    expect(screen.queryByText(/scan/i)).toBeNull();
  });

  it('prints "sample figures" for a sample row and compares nothing', () => {
    render(<FactorCard signal={row({ symbol: 'AAA', score: 60, scoreDelta: 3, sample: true })} solo={false} />);
    shownOnce('sample figures');
    expect(screen.queryByText(/since/i)).toBeNull();
  });

  it('carries the words in no tooltip or hidden copy that would be read a second time', () => {
    const { container } = render(<FactorCard signal={row({ symbol: 'AAA', score: 72, scoreDelta: 5, scoredOn: 'daily' })} solo={false} />);
    expect(container.querySelector('.sr-only')).toBeNull();
    expect(container.querySelector('[title*="since"]')).toBeNull();
    expect(container.querySelector('[aria-label*="since"]')).toBeNull();
  });
});

describe('the Charts page', () => {
  it('shows the words on every holding and watchlist card', () => {
    const signals = demoDashboardData.signals.map((signal, index) => ({ ...signal, scoreDelta: index % 2 ? 4 : -2, scoredOn: 'daily' as const }));
    render(<ChartsView data={{ ...demoDashboardData, mode: 'supabase', signals }} />);
    const bySymbol = new Map(signals.map((signal) => [signal.symbol, signal]));
    const cards = screen.getAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('/tickers/'));
    const carded = [...demoDashboardData.portfolio, ...demoDashboardData.watchlist].filter((item) => bySymbol.has(item.symbol));
    expect(carded.length).toBeGreaterThan(0);
    expect(cards.length).toBe(carded.length);
    for (const card of cards) {
      const symbol = card.getAttribute('href')!.replace('/tickers/', '');
      const delta = bySymbol.get(symbol)!.scoreDelta;
      const words = `${delta > 0 ? 'up' : 'down'} ${Math.abs(delta)} since the previous trading day`;
      expect(within(card).getByText(words)).toBeTruthy();
    }
    expect(screen.queryByText(/since the last scan/)).toBeNull();
  });
});
