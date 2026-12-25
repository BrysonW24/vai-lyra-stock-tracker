// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayBar, DayBarsRead } from '@/lib/market/day-bars';
import { candlesFrom } from '../candles';
import { CHART_LOOK_KEY } from '../chart-choice';
import { HowItIsDoing } from '../HowItIsDoing';
import { HowItIsDoingCard } from '../HowItIsDoingCard';
import { doingViews } from '../how-it-is-doing';

const mocks = vi.hoisted(() => ({ closes: vi.fn(), days: vi.fn(), refresh: vi.fn() }));
vi.mock('@/lib/market/daily-closes', () => ({ readDailyCloses: mocks.closes }));
vi.mock('@/lib/market/day-bars', () => ({ readDayBars: mocks.days }));
vi.mock('@/components/tickers/read-new', () => ({ readNewRows: async () => [] }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

function weekdays(first: string, last: string): string[] {
  const days: string[] = [];
  for (let at = Date.parse(`${first}T00:00:00Z`); at <= Date.parse(`${last}T00:00:00Z`); at += 86_400_000) {
    const day = new Date(at);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) days.push(day.toISOString().slice(0, 10));
  }
  return days;
}
const DATES = weekdays('2025-06-02', '2026-12-23');
const CLOSES = { dates: DATES, closes: DATES.map((_, place) => 100 + place / 10), lastDayFinished: true };
const VIEWS = doingViews('NWR', CLOSES, 'S&P 500', CLOSES);
/** Northwind Robotics, made up. Tue 1 Dec 2026 is the day the tests press. */
const day = (date: string): DayBar => (date === '2026-12-01' ? { date, close: 182.41, range: { open: 177.36, high: 183.95, low: 176.15 }, sharesTraded: 299_000_000 } : { date, close: 178, range: { open: 180, high: 181, low: 177 }, sharesTraded: 221_000_000 });
const DAYS = DATES.filter((date) => date >= '2025-12-23').map(day);
const read = (days: DayBar[]): DayBarsRead => ({ status: 'read', days, currency: 'USD', firstTraded: '2015-01-02', lastDayFinished: true, from: days[0]!.date, daysWithoutRange: 0 });
const NOW = new Date('2026-12-24T03:00:00Z');
const DOT = [{ number: 3, session: '2026-12-01', title: 'An officer bought', detail: '1 Dec · US$1.0m' }];
const show = (days: DayBarsRead = read(DAYS)) => render(<HowItIsDoingCard symbol="NWR" indexName="S&P 500" views={VIEWS} candles={candlesFrom(days, DOT, NOW)} />);
const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));

beforeEach(() => { vi.clearAllMocks(); window.localStorage.clear(); });
afterEach(cleanup);

describe('the Line and Candles switch', () => {
  it('opens on the line, and remembers candles on this device until the line is chosen again', () => {
    const first = show();
    expect(screen.getByRole('radio', { name: 'Line' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('img', { name: /^NWR .* over the past year/ })).toBeTruthy();
    pick('Candles');
    expect(screen.getByRole('img', { name: /^NWR, one bar a week/ })).toBeTruthy();
    first.unmount();
    show();
    expect(screen.getByRole('radio', { name: 'Candles' }).getAttribute('aria-checked')).toBe('true');
    pick('Line');
    expect(window.localStorage.getItem(CHART_LOOK_KEY)).toBeNull();
  });

  it('carries the span across', () => {
    show();
    pick('1M');
    pick('Candles');
    expect(screen.getByRole('radio', { name: '1M' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Each bar is 1 day')).toBeTruthy();
  });
});

describe('a bar that is chosen', () => {
  const choose = () => {
    show();
    pick('1M');
    pick('Candles');
    const control = screen.getByRole('slider', { name: 'Bar to read' });
    const place = DAYS.filter((bar) => bar.date >= '2026-11-23').findIndex((bar) => bar.date === '2026-12-01');
    return { control, place };
  };

  it('shows its four prices, its move and its shares beside the usual, with the words of its dot', () => {
    const { control, place } = choose();
    expect(screen.queryByTestId('candle-day')).toBeNull();
    fireEvent.change(control, { target: { value: String(place) } });
    const card = screen.getByTestId('candle-day');
    expect(within(card).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['OpenedUS$177.36', 'HighestUS$183.95', 'LowestUS$176.15', 'ClosedUS$182.41+2.5% on the day', 'Shares traded299mUsual this month: 221m', '3An officer bought1 Dec · US$1.0m']);
    expect(within(card).getByRole('heading', { name: 'Tue 1 Dec' })).toBeTruthy();
    expect(within(card).getByText('Yahoo Finance daily prices')).toBeTruthy();
    expect(control.getAttribute('aria-valuetext')).toBe('Tue 1 Dec: opened US$177.36, highest US$183.95, lowest US$176.15, closed US$182.41');
  });

  it('takes the bar nearest a press', () => {
    const { control, place } = choose();
    const count = DAYS.filter((bar) => bar.date >= '2026-11-23').length;
    control.getBoundingClientRect = () => ({ left: 40, width: 230, top: 0, height: 190, right: 270, bottom: 190, x: 40, y: 0, toJSON: () => ({}) });
    fireEvent.click(control, { detail: 1, clientX: 40 + ((place + 0.9) / count) * 230 });
    expect(within(screen.getByTestId('candle-day')).getByRole('heading', { name: 'Tue 1 Dec' })).toBeTruthy();
  });

  it('follows a finger held down along the bars, and not a mouse only passing over', () => {
    const { control, place } = choose();
    const count = DAYS.filter((bar) => bar.date >= '2026-11-23').length;
    control.getBoundingClientRect = () => ({ left: 40, width: 230, top: 0, height: 190, right: 270, bottom: 190, x: 40, y: 0, toJSON: () => ({}) });
    const over = (at: number) => 40 + ((at + 0.5) / count) * 230;
    fireEvent.pointerMove(control, { buttons: 0, clientX: over(place) });
    expect(screen.queryByTestId('candle-day')).toBeNull();
    fireEvent.pointerMove(control, { buttons: 1, clientX: over(place) });
    expect(within(screen.getByTestId('candle-day')).getByRole('heading', { name: 'Tue 1 Dec' })).toBeTruthy();
    fireEvent.pointerMove(control, { buttons: 1, clientX: over(place + 1) });
    expect(within(screen.getByTestId('candle-day')).getByRole('heading', { name: 'Wed 2 Dec' })).toBeTruthy();
  });

  it('is let go when the span changes, so a place never points at another day', () => {
    const { control, place } = choose();
    fireEvent.change(control, { target: { value: String(place) } });
    pick('3M');
    expect(screen.queryByTestId('candle-day')).toBeNull();
  });
});

describe('How to read one', () => {
  it('opens under the chart, and its row goes back to the line', () => {
    show();
    pick('Candles');
    fireEvent.click(screen.getByRole('button', { name: 'How to read one' }));
    expect(screen.getByRole('button', { name: 'Hide how to read one' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Back to the plain line/ }));
    expect(screen.getByRole('radio', { name: 'Line' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByRole('region', { name: 'How to read one' })).toBeNull();
  });
});

describe('when there are no bars to draw', () => {
  it('keeps the line and says why when only closes are known', () => {
    show(read(DAYS.map((bar) => ({ ...bar, range: null }))));
    expect(screen.queryByText(/Lyra has only the close/)).toBeNull();
    pick('Candles');
    expect(screen.getByRole('radio', { name: 'Line' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('status').textContent).toContain('Lyra has only the close for this one.');
    expect(screen.getByRole('img', { name: /over the past year/ })).toBeTruthy();
  });

  it('says a failed read did not load, draws nothing, and asks again', () => {
    show({ status: 'unread' });
    pick('Candles');
    expect(screen.getByRole('alert').textContent).toBe('Prices for NWR did not load. Nothing is shown in its place.');
    expect(screen.queryByRole('img')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it('shows a four-day-old listing its four bars with no switch, since it has no line yet', async () => {
    const dates = weekdays('2026-12-18', '2026-12-23');
    mocks.closes.mockResolvedValue({ dates, closes: dates.map(() => 100), lastDayFinished: true });
    mocks.days.mockResolvedValue({ ...read(dates.map(day)), firstTraded: '2026-12-18' });
    render(await HowItIsDoing({ symbol: 'NEWCO' }));
    expect(screen.getByText('4 days of prices so far, 1 bar a day')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
  });
});
