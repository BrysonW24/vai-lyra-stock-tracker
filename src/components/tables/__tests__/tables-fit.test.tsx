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
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.documentElement.style.fontSize = '';
});

/** The page font is 15px, so the 1161px box of a 1280 screen is 77.4rem. */
const ROOT_PX = 15;
const BOX_AT_1280 = 1161 / ROOT_PX;
/** The same box on a 1440 screen, and the narrowest a 768 tablet gives a table inside a padded card. */
const BOX_PX_AT_1440 = 1321;
const BOX_PX_AT_768 = 768 - 40 - 2 - 24;

/** Lay the page out as a browser would: jsdom has no layout, so the box width is given. */
function measureBoxAs(px: number) {
  document.documentElement.style.fontSize = `${ROOT_PX}px`;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: px, height: 0, top: 0, left: 0, right: px, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
}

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

  it('says how many columns are left out: 9 at 1280 with an account, 8 on Solo, and "Show fewer columns" once all show', () => {
    measureBoxAs(1161);
    const account = render(<SignalTable signals={signals} />);
    const button = screen.getByRole('button', { name: 'Show 9 more columns' });
    // The count is the columns with no room at this width.
    expect(headers(screen.getByRole('table')).filter((th) => showsFromRem(th) > BOX_AT_1280)).toHaveLength(9);
    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'Show fewer columns' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer columns' }));
    account.unmount();

    mode.account = false;
    render(<SignalTable signals={signals} />);
    expect(screen.getByRole('button', { name: 'Show 8 more columns' })).toBeTruthy();
  });

  it('counts fewer left out on a wider screen, and offers nothing when every column fits', () => {
    measureBoxAs(BOX_PX_AT_1440);
    const wide = render(<SignalTable signals={signals} />);
    expect(screen.getByRole('button', { name: 'Show 8 more columns' })).toBeTruthy();
    wide.unmount();

    measureBoxAs(136 * ROOT_PX);
    render(<SignalTable signals={signals} />);
    expect(screen.queryByRole('button', { name: /more column|all columns|fewer columns/ })).toBeNull();
  });

  it('is a table, not the short list, on a 768 tablet, and wherever its always-on columns fit', () => {
    render(<SignalTable signals={signals} />);
    const table = screen.getByRole('table');
    const tableFrom = showsFromRem(table.parentElement as HTMLElement);
    expect(tableFrom * ROOT_PX).toBeLessThanOrEqual(BOX_PX_AT_768);
    // The switch is at the narrowest box the always-on columns fit, so the list never shows where the table could.
    expect(tableFrom).toBe(neededRem(table, tableFrom));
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
  it('keeps the ticker and Remove control visible when every column is opened', () => {
    measureBoxAs(1161);
    render(<PortfolioView data={bookData} />);
    const table = screen.getByRole('table');
    fireEvent.click(screen.getByRole('button', { name: /Show \d+ more columns/ }));
    const headings = headers(table);
    expect(headings[0].textContent).toBe('Ticker');
    expect(headings[headings.length - 1].textContent).toBe('Remove');
    expect(classesOf(headings[0])).toContain('left-0');
    expect(classesOf(headings[headings.length - 1])).toContain('right-0');
    const cells = table.querySelectorAll('tbody tr:first-child td');
    expect(classesOf(cells[0])).toContain('left-0');
    expect(classesOf(cells[cells.length - 1])).toContain('right-0');
  });
  it.each([
    [768, BOX_PX_AT_768, 9, false],
    [830, BOX_PX_AT_768 + 62, 9, false],
    [1280, 1161, 7, true],
  ])('fits the Portfolio first view at %ipx and counts its hidden columns', (_viewport, px, hidden, held) => {
    measureBoxAs(px);
    render(<PortfolioView data={bookData} firstView />);
    const table = screen.getByRole('table');
    const box = px / ROOT_PX;
    const visible = headers(table).filter((th) => showsFromRem(th) <= box).map((th) => th.textContent?.trim());
    expect(showsFromRem(table.parentElement!)).toBeLessThanOrEqual(box);
    expect(neededRem(table, box)).toBeLessThanOrEqual(box);
    expect(visible).toContain('Avg Price');
    expect(visible.includes('Held')).toBe(held);
    expect(names(table)).toHaveLength(visible.length + hidden);
    fireEvent.click(screen.getByRole('button', { name: `Show ${hidden} more columns` }));
    expect(headers(table).every((th) => showsFromRem(th) === 0)).toBe(true);
  });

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
    expect(cells[cols.indexOf('Unrealised P/L')].textContent).toBe('US$200.00 / 20.0%');
    expect(showsFromRem(cells[cols.indexOf('Unrealised P/L')])).toBe(0);
    expect(within(cells[cols.indexOf('Remove')]).getByRole('button', { name: 'Remove NVDA' })).toBeTruthy();
  });

  it('shows the score alone when its change was on other prices', () => {
    const signalCell = (extra: object) => {
      const view = render(<PortfolioView data={{ ...bookData, portfolio: [{ ...holding, ...extra }] } as unknown as DashboardData} />);
      const table = screen.getByRole('table');
      const said = within(within(table).getAllByRole('row')[1]).getAllByRole('cell')[names(table).indexOf('Signal')].textContent;
      view.unmount();
      return said;
    };
    expect(signalCell({ scoreDelta: 9 })).toContain('50 +9');
    const alone = signalCell({ scoreDelta: null, hourlyScore: true, changeLeftOut: true });
    expect(alone).toMatch(/^50(?! )/);
    expect(alone).toContain('hourly prices');
    expect(alone).not.toContain('first scan');
  });

  it('shows what was paid and how long it has been held at 1280, and drops RSI and MACD first, then Risk', () => {
    render(<PortfolioView data={bookData} />);
    const table = screen.getByRole('table');
    const from = Object.fromEntries(headers(table).map((th) => [th.textContent?.trim(), showsFromRem(th)]));
    for (const name of ['Avg Price', 'Held', 'Signal', 'Action']) expect(from[name], name).toBeLessThanOrEqual(BOX_AT_1280);
    // The later a column shows, the sooner it is dropped as the box narrows.
    expect(from.RSI).toBeGreaterThan(from.Risk);
    expect(from.MACD).toBeGreaterThan(from.Risk);
    expect(from.Risk).toBeGreaterThan(Math.max(from['Avg Price'], from.Held));
    // The body cells follow their headers, so a figure never shows under the wrong heading.
    const row = within(table).getAllByRole('row')[1];
    const cells = Array.from(row.querySelectorAll('td'));
    expect(cells.map(showsFromRem)).toEqual(headers(table).map(showsFromRem));
  });

  it('says how many columns are left out: 5 at 1280 and at 1440', () => {
    measureBoxAs(1161);
    const narrow = render(<PortfolioView data={bookData} />);
    expect(headers(screen.getByRole('table')).filter((th) => showsFromRem(th) > BOX_AT_1280).map((th) => th.textContent)).toEqual(['Qty', 'Current', 'RSI', 'MACD', 'Risk']);
    fireEvent.click(screen.getByRole('button', { name: 'Show 5 more columns' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer columns' }));
    narrow.unmount();

    measureBoxAs(BOX_PX_AT_1440);
    render(<PortfolioView data={bookData} />);
    expect(screen.getByRole('button', { name: 'Show 5 more columns' })).toBeTruthy();
  });

  it('is a table, not the short list, on a 768 tablet, with the gain or loss in it', () => {
    render(<PortfolioView data={bookData} />);
    const table = screen.getByRole('table');
    const tableFrom = showsFromRem(table.parentElement as Element);
    expect(tableFrom * ROOT_PX).toBeLessThanOrEqual(BOX_PX_AT_768);
    const showing = headers(table).filter((th) => showsFromRem(th) <= BOX_PX_AT_768 / ROOT_PX).map((th) => th.textContent?.trim());
    expect(showing).toEqual(['Ticker', 'Your plan', 'Avg Price', 'Market Value', 'Unrealised P/L', 'Remove']);
  });

  it('keeps the plans under the table, apart from the add form, until a holding asks for its plan', () => {
    const { container } = render(<PortfolioView data={bookData} />);
    // HoldingPlans is mocked away here, so the plans are found by their card.
    const plans = container.querySelector('[data-card="plans"]') as HTMLElement;
    expect(document.getElementById('add-holding')!.contains(plans)).toBe(false);
    expect(screen.getByRole('table').compareDocumentPosition(plans) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(plans.hidden).toBe(true);
  });

  it('shows every column behind "Show all columns"', () => {
    render(<PortfolioView data={bookData} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show all columns' }));
    const table = screen.getByRole('table');
    expect(headers(table)).toHaveLength(15);
    expect(headers(table).every((th) => showsFromRem(th) === 0)).toBe(true);
    expect(fixedRem(table, 'min-w')).toBeGreaterThanOrEqual(neededRem(table, 0) - 0.5);
  });

  it('opens the dedicated Add holding view and restores the book with Back', () => {
    render(<PortfolioView data={bookData} />);
    const form = document.getElementById('add-holding') as HTMLElement;
    expect(form.classList.contains('hidden')).toBe(true);
    const table = screen.getByRole('table');
    expect(table.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(form.contains(table)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Add holding' }));
    expect(form.classList.contains('hidden')).toBe(false);
    expect(screen.getByRole('heading', { name: 'Add holding', level: 1 })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(form.classList.contains('hidden')).toBe(true);
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Portfolio', level: 1 })).toBeTruthy();
  });
});
