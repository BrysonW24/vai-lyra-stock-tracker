/** @vitest-environment jsdom */
/** A company with no score says where Lyra's research on it is, and only when there is some. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TickerNotScanned } from '@/components/TickerNotScanned';
import { buildSmallCapDetail } from '@/lib/small-caps-view';
import { getSmallCapCompanies } from '@/lib/world-radar';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
afterEach(cleanup);

const priceRead = { valid: true, name: 'Example', price: 4.2, currency: 'USD', sessionDate: '2026-12-24', source: 'Yahoo Finance' };
const row = () => within(screen.getByTestId('ticker-score')).queryByRole('link', { name: 'Small company research' });

it('opens the research on every company Small Caps has a page for', () => {
  const symbols = getSmallCapCompanies().map((company) => company.symbol);
  expect(symbols.length).toBeGreaterThan(0);
  for (const symbol of symbols) {
    render(<TickerNotScanned symbol={symbol.toLowerCase()} examples={[]} priceRead={priceRead} />);
    expect(row()?.getAttribute('href')).toBe(`/small-caps/${symbol}`);
    expect(buildSmallCapDetail(symbol, [])).not.toBeNull();
    cleanup();
  }
});

it.each(['CBA.AX', 'NVDA', 'ZZZZ'])('has no such row for %s, which Small Caps has no page for', (symbol) => {
  render(<TickerNotScanned symbol={symbol} examples={[]} priceRead={priceRead} />);
  expect(buildSmallCapDetail(symbol, [])).toBeNull();
  expect(row()).toBeNull();
});

it('has no such row for a ticker that ended', () => {
  render(<TickerNotScanned symbol={getSmallCapCompanies()[0]!.symbol} retired examples={[]} />);
  expect(row()).toBeNull();
});
