// @vitest-environment jsdom
/** Only names in the current scan can be compared; nothing is drawn for a name Lyra has no values for. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ComparisonLab } from '@/components/comparison/ComparisonLab';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(installMemoryStorage);
afterEach(cleanup);

const signal = (symbol: string, score: number, rsi: number): SignalRow => ({
  ...demoDashboardData.signals[0],
  symbol,
  score,
  rsi,
});
const data = {
  ...demoDashboardData,
  signals: [signal('AAA', 40, 70), signal('BBB', 90, 30), signal('CCC', 60, 50), signal('DDD', 10, 20)],
};

const ranked = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[1].textContent);

describe('ComparisonLab', () => {
  it('starts with the first three scanned names, ranked by score', () => {
    render(<ComparisonLab data={data} />);
    expect(ranked()).toEqual(['BBB', 'CCC', 'AAA']);
    expect(screen.getByText(/nothing here is a\s+time series/)).toBeTruthy();
  });

  it('sorts measured values while # remains the original score rank', () => {
    render(<ComparisonLab data={data} />);
    fireEvent.click(screen.getByRole('button', { name: /Sort by RSI/ }));
    fireEvent.click(screen.getByRole('button', { name: /Sort by RSI/ }));
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[1].textContent)).toEqual(['AAA', 'CCC', 'BBB']);
    expect(rows.map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual(['3', '2', '1']);
    expect(screen.getByRole('columnheader', { name: '#' }).getAttribute('aria-sort')).toBeNull();
  });

  it('starts with the holdings that are in the scan, and skips one that is not', () => {
    window.localStorage.setItem(
      'lyra.portfolio.holdings',
      JSON.stringify([
        { symbol: 'DDD', quantity: 1, averageBuyPrice: 10 },
        { symbol: 'ZZZ', quantity: 1, averageBuyPrice: 10 },
      ]),
    );
    render(<ComparisonLab data={data} />);
    expect(ranked()).toEqual(['DDD']);
  });

  it('says a name is not scanned instead of drawing it', () => {
    render(<ComparisonLab data={data} />);
    fireEvent.change(screen.getByPlaceholderText(/Add a scanned ticker/), { target: { value: 'ZZZ' } });
    expect(screen.getByText('Not in the current scan set')).toBeTruthy();
  });

  it('shows the chosen metric and asks for tickers once all are removed', () => {
    render(<ComparisonLab data={data} />);
    fireEvent.click(screen.getByRole('button', { name: 'RSI' }));
    expect(screen.getByText('RSI - current scan')).toBeTruthy();
    for (const symbol of ['AAA', 'BBB', 'CCC']) fireEvent.click(screen.getByRole('button', { name: `${symbol} ×` }));
    expect(screen.getByText(/Select tickers above/)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

it('uses the signed-in portfolio even when the phone has a different Solo book', () => {
  window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'AAA', quantity: 1, averageBuyPrice: 10 }]));
  const signedIn = { ...data, mode: 'supabase' as const, portfolio: [{ ...demoDashboardData.portfolio[0], symbol: 'CCC' }] };
  const { rerender } = render(<ComparisonLab data={signedIn} />);
  expect(ranked()).toEqual(['CCC']);
  rerender(<ComparisonLab data={{ ...signedIn, portfolio: [] }} />);
  fireEvent.click(screen.getByRole('button', { name: /Use my portfolio/i }));
  expect(screen.getByRole('status').textContent).toMatch(/No holdings match/);
  expect(ranked()).toEqual(['CCC']);
});
