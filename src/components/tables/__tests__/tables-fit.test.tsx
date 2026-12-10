// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignalTable } from '@/components/SignalTable';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

/**
 * Row 464: on a 1280 screen the radar table was 1749px in a 1161px box with "Explain" off the right
 * edge, and the holdings table was 1180px in an 809px card with "Unrealised P/L" and "Remove" off the
 * edge. Both tables now leave out the columns their box has no room for, and "Show all columns" puts
 * them back. This reads the rendered tables: for every box width it adds up the widths of the columns
 * that show at that width and checks the total is no wider than the box.
 */
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
// An account has a Last Alert column; Solo, which sends no alerts, does not.
const mode = vi.hoisted(() => ({ account: true }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => mode.account,
}));
// The forms under the table are not under test, and their ticker lists make every lookup slow.
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/components/portfolio/ImportHoldings', () => ({ ImportHoldings: () => null }));
vi.mock('@/components/portfolio/HoldingPlans', () => ({ HoldingPlans: () => null }));
vi.mock('@/components/portfolio/PortfolioFrame', () => ({ PortfolioFrame: () => null }));

beforeEach(() => {
  mode.account = true;
  installMemoryStorage();
});
afterEach(cleanup);

/** The page font is 15px, so the 1161px box of a 1280 screen is 77.4rem. */
const ROOT_PX = 15;
const BOX_AT_1280 = 1161 / ROOT_PX;

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

/** Width a class list fixes, in rem: w-28 is 7, w-[4.5rem] is 4.5, min-w-[1500px] is 100. */
function fixedRem(el: Element, prefix: 'w' | 'min-w'): number {
  for (const cls of classesOf(el)) {
    const scale = cls.match(new RegExp(`^${prefix}-(\\d+(?:\\.\\d+)?)$`));
    if (scale) return Number(scale[1]) / 4;
    const rem = cls.match(new RegExp(`^${prefix}-\\[(\\d+(?:\\.\\d+)?)rem\\]$`));
    if (rem) return Number(rem[1]);
    const px = cls.match(new RegExp(`^${prefix}-\\[(\\d+(?:\\.\\d+)?)px\\]$`));
    if (px) return Number(px[1]) / ROOT_PX;
  }
  return 0;
}

/** The box width (rem) from which an element shows: 0 when it always shows. */
function showsFromRem(el: Element): number {
  const classes = classesOf(el);
  if (!classes.includes('hidden')) return 0;
  const from = classes.map((cls) => cls.match(/^\[@container_\(min-width:(\d+(?:\.\d+)?)rem\)\]:(?:table-cell|block)$/)).find(Boolean);
  // Hidden with no box width that brings it back (for example a screen-width rule): never counted as showing.
  return from ? Number(from[1]) : Number.POSITIVE_INFINITY;
}

// Read straight from the header row: a role lookup walks every cell of every row.
const headers = (table: HTMLElement) => Array.from(table.querySelectorAll<HTMLTableCellElement>('thead th'));
const names = (table: HTMLElement) => headers(table).map((th) => th.textContent?.trim() ?? '');

/** The width the table needs when its box is `box` rem wide. */
function neededRem(table: HTMLElement, box: number): number {
  return neededFrom(columnsOf(table), fixedRem(table, 'min-w'), box);
}
const columnsOf = (table: HTMLElement) => headers(table).map((th) => ({ from: showsFromRem(th), width: fixedRem(th, 'w') }));
function neededFrom(columns: Array<{ from: number; width: number }>, minWidth: number, box: number): number {
  const showing = columns.filter((col) => col.from <= box).reduce((sum, col) => sum + col.width, 0);
  return Math.max(showing, minWidth);
}

function expectFitsEveryBox(table: HTMLElement) {
  const tableFrom = showsFromRem(table.parentElement as Element);
  const boxes = [BOX_AT_1280];
  for (let box = Math.max(tableFrom, 40); box <= 160; box += 0.5) boxes.push(box);
  const columns = columnsOf(table);
  const minWidth = fixedRem(table, 'min-w');
  // Every column carries a width, so the sum is the real width and not a guess.
  expect(columns.every((col) => col.width > 0)).toBe(true);
  const tooWide = boxes.filter((box) => neededFrom(columns, minWidth, box) > box);
  expect(tooWide, 'box widths (rem) where the table is wider than its box').toEqual([]);
}

const holding = {
  id: 'h1', symbol: 'NVDA', quantity: 10, averagePrice: 100, currentPrice: 120, marketValue: 1200, unrealisedPnl: 200,
  unrealisedPnlPercent: 20, portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'watchlist_setup',
  actionState: 'hold', suggestedAction: 'Hold', rsi: 50, macdState: 'Below signal, improving', riskState: 'neutral', currency: 'USD',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
};
const signals = demoDashboardData.signals.slice(0, 6);
const bookData = { generatedFrom: 'supabase', mode: 'supabase', portfolio: [holding], signals: [], latestRun: { timeframe: '1h' } } as unknown as DashboardData;

describe('the radar table', () => {
  it('is never wider than its box, at 1280 or any other width', () => {
    render(<SignalTable signals={signals} />);
    expectFitsEveryBox(screen.getByRole('table'));
  });

  it('puts Explain straight after Signal Status, showing at every width', () => {
    render(<SignalTable signals={signals} />);
    const table = screen.getByRole('table');
    const cols = names(table);
    expect(cols[cols.indexOf('Signal Status') + 1]).toBe('Explain');
    const explain = headers(table)[cols.indexOf('Explain')];
    expect(showsFromRem(explain)).toBe(0);
    // The button itself sits in that column, in every row.
    const first = signals[0].symbol;
    const button = within(table).getByLabelText(`Explain ${first} signal`);
    const cell = button.closest('td') as HTMLTableCellElement;
    expect(cell.cellIndex).toBe(cols.indexOf('Explain'));
    expect(showsFromRem(cell)).toBe(0);
  });

  it('keeps ticker, price, score and status at every width, and has room for the company name at 1280', () => {
    render(<SignalTable signals={signals} />);
    const table = screen.getByRole('table');
    const from = Object.fromEntries(headers(table).map((th) => [th.textContent?.trim(), showsFromRem(th)]));
    for (const name of ['Ticker', 'Price', '1D %', 'Score', 'Delta', 'Signal Status']) expect(from[name], name).toBe(0);
    expect(from.Company).toBeLessThanOrEqual(BOX_AT_1280);
    expect(from.Action).toBeLessThanOrEqual(BOX_AT_1280);
  });

  it('shows every column behind "Show all columns", and remembers the choice', () => {
    const first = render(<SignalTable signals={signals} />);
    const button = screen.getByRole('button', { name: 'Show all columns' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(headers(screen.getByRole('table')).some((th) => showsFromRem(th) > 0)).toBe(true);

    fireEvent.click(button);
    const all = screen.getByRole('button', { name: 'Show fewer columns' });
    expect(all.getAttribute('aria-pressed')).toBe('true');
    const table = screen.getByRole('table');
    expect(headers(table)).toHaveLength(21);
    expect(headers(table).every((th) => showsFromRem(th) === 0)).toBe(true);
    // With every column showing the table is as wide as its columns, so none is squashed.
    expect(fixedRem(table, 'min-w')).toBeGreaterThanOrEqual(neededRem(table, 0) - 0.5);

    first.unmount();
    render(<SignalTable signals={signals} />);
    expect(screen.getByRole('button', { name: 'Show fewer columns' })).toBeTruthy();
  });

  it('is one column narrower in Solo, where there is no Last Alert column, and still fits', () => {
    mode.account = false;
    render(<SignalTable signals={signals} />);
    expectFitsEveryBox(screen.getByRole('table'));
    fireEvent.click(screen.getByRole('button', { name: 'Show all columns' }));
    const table = screen.getByRole('table');
    expect(headers(table)).toHaveLength(20);
    expect(headers(table).map((th) => th.textContent)).not.toContain('Last Alert');
    expect(fixedRem(table, 'min-w')).toBe(neededRem(table, 0));
  });

  it('swaps the table for the short list at one box width, so one of them always shows', () => {
    const { container } = render(<SignalTable signals={signals} />);
    const tableBox = screen.getByRole('table').parentElement as HTMLElement;
    const tableFrom = showsFromRem(tableBox);
    expect(tableFrom).toBeGreaterThan(0);
    expect(Number.isFinite(tableFrom)).toBe(true);
    const list = container.querySelector('[data-view="list"]') as HTMLElement;
    expect(tableBox.getAttribute('data-view')).toBe('table');
    expect(classesOf(list)).toContain(`[@container_(min-width:${tableFrom}rem)]:hidden`);
    // Both sit in a box that reports its own width.
    expect(classesOf(tableBox.parentElement as Element)).toContain('[container-type:inline-size]');
  });
});

describe('the holdings table', () => {
  it('is never wider than its box, at 1280 or any other width', () => {
    render(<PortfolioView data={bookData} />);
    expectFitsEveryBox(screen.getByRole('table'));
  });

  it('puts Unrealised P/L straight after Market Value, both showing at every width with Remove', () => {
    render(<PortfolioView data={bookData} />);
    const table = screen.getByRole('table');
    const cols = names(table);
    expect(cols[cols.indexOf('Market Value') + 1]).toBe('Unrealised P/L');
    for (const name of ['Ticker', 'Market Value', 'Unrealised P/L', 'Remove']) {
      expect(showsFromRem(headers(table)[cols.indexOf(name)]), name).toBe(0);
    }
    const row = within(table).getAllByRole('row')[1];
    const cells = within(row).getAllByRole('cell');
    expect(cells[cols.indexOf('Unrealised P/L')].textContent).toBe('$200.00 / 20.0%');
    expect(showsFromRem(cells[cols.indexOf('Unrealised P/L')])).toBe(0);
    expect(within(cells[cols.indexOf('Remove')]).getByRole('button', { name: 'Remove NVDA' })).toBeTruthy();
  });

  it('shows every column behind "Show all columns"', () => {
    render(<PortfolioView data={bookData} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show all columns' }));
    const table = screen.getByRole('table');
    expect(headers(table)).toHaveLength(15);
    expect(headers(table).every((th) => showsFromRem(th) === 0)).toBe(true);
    expect(fixedRem(table, 'min-w')).toBeGreaterThanOrEqual(neededRem(table, 0) - 0.5);
  });

  it('has an Add holding link in its header that goes to the form underneath', () => {
    render(<PortfolioView data={bookData} />);
    const link = screen.getByRole('link', { name: 'Add holding' });
    expect(link.getAttribute('href')).toBe('#add-holding');
    const form = document.getElementById('add-holding') as HTMLElement;
    expect(within(form).getByRole('heading', { name: 'Add holding' })).toBeTruthy();
    // The form no longer sits beside the table: it comes after the holdings panel in the page.
    const table = screen.getByRole('table');
    expect(table.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(form.parentElement?.contains(table)).toBe(false);
  });
});
