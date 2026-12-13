// @vitest-environment jsdom
/**
 * Row 615 (walk V9-019): the watchlist triggers table was 14 columns and at least 1120px, so at 1280 and
 * 768 the last columns (RSI, Hist, Vol, Trigger) sat behind a sideways scroll. The columns that judge a
 * trigger stay in the row; Category, the three technicals, the level note and the note open in a detail
 * row per name, where nothing is cut. The width itself is measured in a real browser by
 * tests/e2e/watch-table-fit.e2e.ts; this checks the structure.
 */
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

afterEach(cleanup);

const rows = demoDashboardData.watchlist;
const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

function table() {
  const { container } = render(<WatchTriggers rows={rows} signals={demoDashboardData.signals} soloMode={false} />);
  return container.querySelector('table') as HTMLTableElement;
}

describe('the watchlist triggers table fits its box (row 615)', () => {
  it('sorts checked raw gaps, keeps unknowns last and leaves action columns as actions', () => {
    const priced = rows.slice(0, 3).map((row, index) => ({
      ...row,
      symbol: ['AAA', 'BBB', 'CCC'][index],
      targetBuyZone: 100,
      distanceToTarget: [9.8, -2, Number.NaN][index],
      levelUnchecked: index === 2,
    }));
    const { container } = render(<WatchTriggers rows={priced} signals={demoDashboardData.signals} soloMode={false} />);
    const t = container.querySelector('table') as HTMLTableElement;
    const order = () => [...t.querySelectorAll('tbody > tr:not([data-watch-detail]) td:first-child a')].map((link) => link.textContent?.trim());
    expect(order()).toEqual(['AAA', 'BBB', 'CCC']);
    const sort = within(t).getByRole('button', { name: 'Sort by Gap, %' });
    fireEvent.click(sort);
    expect(order()).toEqual(['BBB', 'AAA', 'CCC']);
    expect([...t.querySelectorAll('th')].find((th) => th.textContent === 'Gap, %')?.getAttribute('aria-sort')).toBe('ascending');
    fireEvent.click(within(t).getByRole('button', { name: /Sort by Gap, %, currently ascending/ }));
    expect(order()).toEqual(['AAA', 'BBB', 'CCC']);
    const heads = [...t.querySelectorAll('th')];
    expect(heads.every((th) => th.scope === 'col' && Boolean(th.getAttribute('aria-description')))).toBe(true);
    expect(heads.find((th) => th.textContent === 'Current')?.querySelector('button')).toBeNull();
    expect(classesOf(heads[0])).toContain('left-0');
    expect(classesOf(heads[heads.length - 1])).toContain('right-0');
  });

  it('has no fixed minimum width and keeps only the columns that judge a trigger', () => {
    const t = table();
    expect(classesOf(t).some((c) => /^min-w-/.test(c))).toBe(false);
    expect(classesOf(t)).toContain('w-full');
    const headers = [...t.querySelectorAll('thead th')].map((th) => th.textContent?.trim());
    expect(headers).toEqual(['Ticker', 'Your level', 'Current', 'Day', 'Gap, %', 'Setup', 'Status', 'Alert', 'Details']);
  });

  it('opens each name\'s RSI, MACD, volume, category and notes in a detail row, cut nowhere', () => {
    expect(rows.length).toBeGreaterThan(1);
    const t = table();
    const first = rows[0];
    const toggle = within(t).getByRole('button', { name: `Show RSI, MACD, volume and notes for ${first.symbol}` });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const detail = document.getElementById(toggle.getAttribute('aria-controls') ?? '') as HTMLTableRowElement;
    expect(detail.hidden).toBe(true);
    expect((detail.querySelector('td') as HTMLTableCellElement).colSpan).toBe(9);

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe(`Hide RSI, MACD, volume and notes for ${first.symbol}`);
    expect(detail.hidden).toBe(false);
    for (const label of ['Category', 'RSI (0-100)', 'MACD trend', 'Volume vs normal, x']) expect(within(detail).getByText(label)).toBeTruthy();
    if (first.notes) expect(detail.textContent).toContain(first.notes);
    // The other names stay closed.
    const others = within(t).getAllByRole('button', { name: /^Show RSI/ });
    expect(others.length).toBe(rows.length - 1);

    for (const el of t.querySelectorAll('*')) expect(classesOf(el).some((c) => /truncate|line-clamp/.test(c)), el.textContent ?? '').toBe(false);
  });

  it('shows the company under its ticker, wrapping rather than widening the column', () => {
    const t = table();
    const name = within(t).getByText(rows[0].companyName);
    expect(name.closest('td')?.querySelector('a')?.textContent).toContain(rows[0].symbol);
    expect(classesOf(name)).toEqual(expect.arrayContaining(['whitespace-normal', 'break-words']));
  });
});
