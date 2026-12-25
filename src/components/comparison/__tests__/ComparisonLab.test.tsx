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

/** The reader's own book on this phone, which the page starts from. */
const holds = (...symbols: string[]) =>
  window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify(symbols.map((symbol) => ({ symbol, quantity: 1, averageBuyPrice: 10 }))));
beforeEach(() => {
  installMemoryStorage();
  holds('AAA', 'BBB', 'CCC');
});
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
  it('starts with the reader\'s names, across the table high score first, with every figure a row', () => {
    render(<ComparisonLab data={data} />);
    expect(columns()).toEqual(['BBB', 'CCC', 'AAA']);
    expect(within(screen.getByRole('table')).getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual([
      'Price', 'Move on Tue 2 June', 'Score↓', 'Change in score', 'Momentum (RSI)', 'Trend (MACD)', 'Volume vs usual', 'Above 60-day low',
    ]);
    expect(screen.getByRole('rowheader', { name: /Score/ }).getAttribute('aria-sort')).toBe('descending');
    // The chosen names keep the reader's order, with company and industry where the scan knows it.
    expect(chosen()[1]).toContain('BBB Corp · Networking');
    expect(within(screen.getByRole('region', { name: 'Score' })).getByText('Highest score')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Score' })).getByText('BBB · BBB Corp')).toBeTruthy();
    expect(screen.getByText(/No history is kept per name yet/)).toBeTruthy();
  });

  it('says whose prices the figures are on, and the close only when every name shares it', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T02:00:00Z'));
    try {
      const at = (day: string, extra: Partial<SignalRow> = {}) => ({ priceDay: day, lastUpdated: '2026-12-11T21:30:00Z', ...extra });
      const words = (...rows: SignalRow[]) => {
        const text = render(<ComparisonLab data={{ ...data, signals: rows }} />).container.textContent?.replace(/\u00a0/g, ' ');
        cleanup();
        return text;
      };
      expect(words(signal('AAA', 40, 70, at('2026-12-11')), signal('BBB', 90, 30, at('2026-12-11')))).toContain('From the latest scan only, on Yahoo Finance prices to Fri 11 Dec. No history');
      expect(words(signal('AAA', 40, 70, at('2026-12-11')), signal('BBB', 90, 30, at('2026-12-10')))).toContain('From the latest scan only, on Yahoo Finance prices. No history');
      expect(words(signal('AAA', 40, 70, at('2026-12-11', { sample: true })), signal('BBB', 90, 30, at('2026-12-11')))).toContain('From the latest scan only. No history');
    } finally {
      vi.useRealTimers();
    }
  });

  it('leads the table with each name\'s price in its own currency and the day\'s move', () => {
    holds('AAA', 'BHP.AX');
    render(<ComparisonLab data={{ ...data, signals: [signal('AAA', 40, 70, { close: 123.45, priceChange1d: -1.25, priceDay: '2026-06-02' }), signal('BHP.AX', 60, 50, { close: 45.1, priceChange1d: 0.8, priceDay: '2026-06-02' })] }} />);
    expect(columns()).toEqual(['BHP.AX', 'AAA']);
    expect(within(screen.getByRole('row', { name: /^Price/ })).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['A$45.10', 'US$123.45']);
    expect(within(screen.getByRole('row', { name: /^Move on Tue 2 June/ })).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['+0.8%', '-1.3%']);
  });

  describe('the session a move is from', () => {
    // Fri 18 Dec 2026, 11:00am in New York and Sat 19 Dec, 3:00am in Sydney.
    beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-18T16:00:00Z'), toFake: ['Date'] }));
    afterEach(() => vi.useRealTimers());
    const moves = (a: Partial<SignalRow>, b: Partial<SignalRow>) => {
      holds('AAA', 'BBB');
      render(<ComparisonLab data={{ ...data, signals: [signal('AAA', 90, 70, { priceChange1d: 1, ...a }), signal('BBB', 40, 50, { priceChange1d: -2, ...b })] }} />);
      const row = within(screen.getByRole('table')).getAllByRole('row')[2]!;
      return [within(row).getByRole('rowheader').textContent, ...within(row).getAllByRole('cell').map((c) => c.textContent)];
    };

    it('names a finished session by its date', () => {
      expect(moves({ priceDay: '2026-12-17' }, { priceDay: '2026-12-17' })).toEqual(['Move on Thu 17 Dec', '+1.0%', '-2.0%']);
    });

    it('says Today only while that day is still trading', () => {
      expect(moves({ priceDay: '2026-12-18', priceFinal: false }, { priceDay: '2026-12-18', priceFinal: false })[0]).toBe('Today');
      cleanup();
      // Left unfinished by a scan that stopped days ago: still not today.
      expect(moves({ priceDay: '2026-12-15', priceFinal: false }, { priceDay: '2026-12-15', priceFinal: false })[0]).toBe('Move on Tue 15 Dec');
    });

    it('gives each figure its own session when they differ', () => {
      expect(moves({ priceDay: '2026-12-18', priceFinal: false }, { priceDay: '2026-12-17' })).toEqual(['Last session', '+1.0% Today', '-2.0% Thu 17 Dec']);
    });

    it('a US and an ASX stock read at one moment, with no stored day, each carry their own exchange\'s day', () => {
      // 8:00pm UTC on Tue 2 June is 4:00pm that Tuesday in New York and 6:00am on Wednesday in Sydney.
      const read = { priceDay: null, lastUpdated: '2026-06-02T20:00:00Z' };
      holds('AAA', 'BHP.AX');
      render(<ComparisonLab data={{ ...data, signals: [signal('AAA', 40, 70, { ...read, priceChange1d: -1.25 }), signal('BHP.AX', 60, 50, { ...read, priceChange1d: 0.8 })] }} />);
      expect(within(screen.getByRole('row', { name: /^Last session/ })).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['+0.8% Wed 3 June', '-1.3% Tue 2 June']);
    });

    it('claims no day when none is stored, and still sorts by the move', () => {
      expect(moves({ priceDay: null, lastUpdated: '' }, { priceDay: null, lastUpdated: '' })[0]).toBe('Last session');
      fireEvent.click(screen.getByRole('button', { name: 'Sort by Last session' }));
      expect(screen.getByRole('rowheader', { name: /Last session/ }).getAttribute('aria-sort')).toBe('descending');
      fireEvent.click(screen.getByRole('button', { name: 'Sort by Last session' }));
      expect(columns()).toEqual(['BBB', 'AAA']);
    });
  });

  it('prints "-" for a move that was not read, never +0.0%, and for a price that is not one', () => {
    // A stored scan row with no day change, as Production returns it: the move is NaN, never a placeholder 0.
    holds('AAA', 'BBB');
    render(<ComparisonLab data={{ ...data, signals: [signal('AAA', 40, 70, { close: 20, priceChange1d: Number.NaN }), signal('BBB', 60, 50, { close: 0, priceChange1d: 0 })] }} />);
    expect(columns()).toEqual(['BBB', 'AAA']);
    expect(within(screen.getByRole('row', { name: /^Move on Tue 2 June/ })).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['+0.0%', '-']);
    expect(within(screen.getByRole('row', { name: /^Price/ })).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['-', 'US$20.00']);
    // Sorted by the move, the name whose move is not known goes last either way.
    fireEvent.click(screen.getByRole('button', { name: 'Sort by Move on Tue 2 June' }));
    expect(columns()).toEqual(['BBB', 'AAA']);
    fireEvent.click(screen.getByRole('button', { name: 'Sort by Move on Tue 2 June' }));
    expect(columns()).toEqual(['BBB', 'AAA']);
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

  it('chooses nothing for a reader who holds none of the scan, and says to pick two', () => {
    window.localStorage.clear();
    render(<ComparisonLab data={data} />);
    expect(screen.getByText('Pick two names to compare.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Chosen names' })).toBeNull();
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

  it('marks each name whose session is open as a finished day\'s, in its own row', () => {
    const open = { priceFinal: false, scoredThrough: '2026-12-16' };
    render(<ComparisonLab data={{ ...data, signals: [signal('AAA', 50, 40, open), signal('BBB', 60, 45), signal('CCC', 70, 45, open)] }} />);
    const rows = within(screen.getByRole('region', { name: 'Chosen names' })).getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('[data-testid="as-of-mark"]') !== null)).toEqual([true, false, true]);
  });

  it('does not crash on a name with no score: it prints "-", sorts last and is left out of the score card', () => {
    render(<ComparisonLab data={{ ...data, signals: [signal('AAA', Number.NaN, 40), signal('BBB', 60, Number.NaN), signal('CCC', 70, 45)] }} />);
    expect(columns()).toEqual(['CCC', 'BBB', 'AAA']);
    const score = screen.getByRole('region', { name: 'Score' });
    expect(within(score).getByText('Higher score')).toBeTruthy();
    expect(within(score).getByText('CCC · CCC Corp')).toBeTruthy();
    expect(within(score).getByText('AAA is not scored yet, so it is left out.')).toBeTruthy();
    expect(screen.getByRole('table').textContent).not.toContain('NaN');
    // Missing figures go last whichever way the names are sorted, and ties fall back to the ticker.
    fireEvent.click(screen.getByRole('button', { name: 'Sort by Momentum (RSI)' }));
    expect(columns()).toEqual(['CCC', 'AAA', 'BBB']);
    fireEvent.click(screen.getByRole('button', { name: 'Sort by Momentum (RSI)' }));
    expect(columns()).toEqual(['AAA', 'CCC', 'BBB']);
  });

  it('says "Not scored yet." when no chosen name has a score', () => {
    render(<ComparisonLab data={{ ...data, signals: [signal('AAA', Number.NaN, 40), signal('BBB', Number.POSITIVE_INFINITY, 45)] }} />);
    expect(within(screen.getByRole('region', { name: 'Score' })).getByText('Not scored yet.')).toBeTruthy();
    expect(screen.getByRole('table').textContent).not.toMatch(/NaN|Infinity/);
  });

  it('compares scores as printed, so 80.2 and 79.6 are the same score', () => {
    render(<ComparisonLab data={{ ...data, signals: [signal('AAA', 80.2, 40), signal('BBB', 79.6, 45)] }} />);
    const score = screen.getByRole('region', { name: 'Score' });
    expect(within(score).getByText('Same score')).toBeTruthy();
    expect(within(score).getByText('AAA and BBB')).toBeTruthy();
    expect(columns()).toEqual(['AAA', 'BBB']);
  });

  it('refuses a seventh name out loud and leaves the six alone', () => {
    const many = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG'].map((t, i) => signal(t, 10 + i, 40));
    render(<ComparisonLab data={{ ...data, signals: many }} />);
    for (const t of ['DDD', 'EEE', 'FFF']) {
      fireEvent.change(screen.getByLabelText('Add a name'), { target: { value: t } });
      fireEvent.click(screen.getByRole('button', { name: `Add ${t}` }));
    }
    expect(chosen()).toHaveLength(6);
    fireEvent.change(screen.getByLabelText('Add a name'), { target: { value: 'GGG' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add GGG' }));
    const notice = screen.getByText('Six at most.').closest('[role="status"]')!;
    expect(notice.textContent!.replace(/\s+/g, ' ')).toContain('Remove one to add another.');
    expect(chosen().map((row) => row.slice(0, 3))).toEqual(['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF']);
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
