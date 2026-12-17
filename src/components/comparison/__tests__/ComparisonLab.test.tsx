// @vitest-environment jsdom
/**
 * Compare names as explore-comparison.html draws it: chosen names as rows, the higher score, one table with
 * the names across. Only names in the latest scan can be compared; nothing is drawn for a name Lyra has no
 * values for, and nothing is drawn over time.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComparisonLab } from '@/components/comparison/ComparisonLab';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

beforeEach(installMemoryStorage);
afterEach(cleanup);

const signal = (symbol: string, score: number, rsi: number, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...demoDashboardData.signals[0],
  symbol,
  companyName: `${symbol} Corp`,
  score,
  rsi,
  priceFinal: true,
  sample: false,
  ...extra,
});
const data = {
  ...demoDashboardData,
  tickers: [{ ...demoDashboardData.tickers[0], symbol: 'BBB', industry: 'Networking' }],
  signals: [signal('AAA', 40, 70), signal('BBB', 90, 30), signal('CCC', 60, 50), signal('DDD', 10, 20)],
};

/** The names across the table, in the order drawn. */
const columns = () => within(screen.getByRole('table')).getAllByRole('columnheader').map((cell) => cell.textContent);
const chosen = () => within(screen.getByRole('region', { name: 'Chosen names' })).getAllByRole('listitem').map((row) => row.textContent);

describe('Compare names', () => {
  it('starts with the first three scanned names, across the table high score first, with every figure a row', () => {
    render(<ComparisonLab data={data} />);
    expect(columns()).toEqual(['BBB', 'CCC', 'AAA']);
    expect(within(screen.getByRole('table')).getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual([
      'Score↓', 'Change in score', 'Today', 'Momentum (RSI)', 'Trend (MACD)', 'Volume vs usual', 'Above 60-day low',
    ]);
    expect(screen.getByRole('rowheader', { name: /Score/ }).getAttribute('aria-sort')).toBe('descending');
    // The chosen names keep the reader's order, with company and industry where the scan knows it.
    expect(chosen()[1]).toContain('BBB Corp · Networking');
    expect(within(screen.getByRole('region', { name: 'Score' })).getByText('Highest score')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Score' })).getByText('BBB · BBB Corp')).toBeTruthy();
    expect(screen.getByText(/No history is kept per name yet/)).toBeTruthy();
  });

  it('sorts the names by a figure on a tap, and turns the order round on a second tap', () => {
    render(<ComparisonLab data={data} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sort by Momentum (RSI)' }));
    expect(columns()).toEqual(['AAA', 'CCC', 'BBB']);
    expect(screen.getByRole('rowheader', { name: /Momentum/ }).getAttribute('aria-sort')).toBe('descending');
    fireEvent.click(screen.getByRole('button', { name: 'Sort by Momentum (RSI)' }));
    expect(columns()).toEqual(['BBB', 'CCC', 'AAA']);
    expect(screen.getByRole('rowheader', { name: /Momentum/ }).getAttribute('aria-sort')).toBe('ascending');
    expect(screen.getByRole('rowheader', { name: /^Score/ }).getAttribute('aria-sort')).toBeNull();
  });

  it('starts with the holdings that are in the scan, skips one that is not, and asks for one more', () => {
    window.localStorage.setItem(
      'lyra.portfolio.holdings',
      JSON.stringify([
        { symbol: 'DDD', quantity: 1, averageBuyPrice: 10 },
        { symbol: 'ZZZ', quantity: 1, averageBuyPrice: 10 },
      ]),
    );
    render(<ComparisonLab data={data} />);
    expect(chosen()).toHaveLength(1);
    expect(screen.getByText('Pick one more name to compare.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('adds a name from the field, by ticker or company, and says when a name is not scanned', () => {
    render(<ComparisonLab data={data} />);
    const field = screen.getByLabelText('Add a name');
    fireEvent.change(field, { target: { value: 'ZZZ' } });
    expect(screen.getByText('Not in the latest scan.')).toBeTruthy();
    fireEvent.change(field, { target: { value: 'ddd corp' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add DDD' }));
    expect(columns()).toContain('DDD');
    expect((field as HTMLInputElement).value).toBe('');
  });

  it('asks for two names once all are removed, with Use my portfolio as the one main button', () => {
    render(<ComparisonLab data={data} />);
    for (const symbol of ['AAA', 'BBB', 'CCC']) fireEvent.click(screen.getByRole('button', { name: `Remove ${symbol}` }));
    expect(screen.getByText('Pick two names to compare.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Chosen names' })).toBeNull();
  });

  it('names a tie instead of picking one, and marks a sample row as a sample', () => {
    render(<ComparisonLab data={{ ...data, signals: [signal('AAA', 50, 40, { sample: true }), signal('BBB', 50, 45)] }} />);
    expect(within(screen.getByRole('region', { name: 'Score' })).getByText('Same score')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Score' })).getByText('AAA and BBB')).toBeTruthy();
    const rows = within(screen.getByRole('region', { name: 'Chosen names' })).getAllByRole('listitem');
    expect(rows[0].querySelector('[data-mark="sample"]')).not.toBeNull();
    expect(rows[1].querySelector('[data-mark="sample"]')).toBeNull();
  });

  it('marks the score as a finished day\'s while the session is open', () => {
    render(<ComparisonLab data={{ ...data, signals: [signal('AAA', 50, 40, { priceFinal: false, scoredThrough: '2026-12-16' }), signal('BBB', 60, 45)] }} />);
    expect(screen.getByTestId('as-of-mark')).toBeTruthy();
  });
});

it('uses the signed-in portfolio even when the phone has a different Solo book', () => {
  window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'AAA', quantity: 1, averageBuyPrice: 10 }]));
  const signedIn = { ...data, mode: 'supabase' as const, portfolio: [{ ...demoDashboardData.portfolio[0], symbol: 'CCC' }] };
  const { rerender } = render(<ComparisonLab data={signedIn} />);
  expect(chosen()[0]).toContain('CCC');
  rerender(<ComparisonLab data={{ ...signedIn, portfolio: [] }} />);
  fireEvent.click(screen.getByRole('button', { name: /Use my portfolio/i }));
  expect(screen.getByText('No holdings match the latest scan.')).toBeTruthy();
  expect(chosen()[0]).toContain('CCC');
});
