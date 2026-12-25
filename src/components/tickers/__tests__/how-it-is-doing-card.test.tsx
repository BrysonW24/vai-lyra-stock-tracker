// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HowItIsDoing } from '../HowItIsDoing';
import { HowItIsDoingCard } from '../HowItIsDoingCard';
import { doingViews, type Closes } from '../how-it-is-doing';

const mocks = vi.hoisted(() => ({ closes: vi.fn() }));
vi.mock('@/lib/market/daily-closes', () => ({ readDailyCloses: mocks.closes }));
// The candles have their own tests, in candles-card.test.tsx: here their read did not come back, so nothing leaves the machine.
vi.mock('@/lib/market/day-bars', () => ({ readDayBars: async () => ({ status: 'unread' }) }));
// Nothing new is stored for these names: the dots are tested with the rows, in what-is-new-card.test.tsx.
vi.mock('@/components/tickers/read-new', () => ({ readNewRows: async () => [] }));

function weekdays(first: string, last: string): string[] {
  const days: string[] = [];
  for (let at = Date.parse(`${first}T00:00:00Z`); at <= Date.parse(`${last}T00:00:00Z`); at += 86_400_000) {
    const day = new Date(at);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) days.push(day.toISOString().slice(0, 10));
  }
  return days;
}
/** Made-up closes: the price holds up to and on each turn day, and is the next price from the day after. */
function steps(dates: string[], start: number, turns: Array<[string, number]>): Closes {
  return { dates, closes: dates.map((day) => turns.reduce((price, [turn, after]) => (day > turn ? after : price), start)), lastDayFinished: true };
}

const DAYS = weekdays('2021-12-24', '2026-12-23');
// Northwind Robotics, a made-up company. Its close was 100 on 23 Dec 2025 (a year before the last close),
// 122 on 23 Sep 2026 (three months before), 135 on 23 Nov (a month before) and 138 on 23 Dec 2026.
const NWR = steps(DAYS, 100, [['2026-09-22', 122], ['2026-11-20', 135], ['2026-12-01', 138]]);
const INDEX = steps(DAYS, 5000, [['2026-09-22', 5400], ['2026-11-20', 5500], ['2026-12-01', 5550]]);

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('the How it is doing card', () => {
  it('opens on the past year, with the index beside it and both lines named', () => {
    render(<HowItIsDoingCard symbol="NWR" indexName="S&P 500" views={doingViews('NWR', NWR, 'S&P 500', INDEX)} />);
    const card = screen.getByRole('region', { name: 'How it is doing' });
    expect(within(card).getByText('Past year')).toBeTruthy();
    expect(within(card).getByText('+38%')).toBeTruthy();
    // Whose closes, and the last day of them in full, so an old read cannot pass for a new one.
    expect(within(card).getByText('Yahoo Finance daily closes, to 23 Dec 2026')).toBeTruthy();
    expect(within(card).getByText('S&P 500 +11%, so 27 points ahead')).toBeTruthy();
    expect(within(card).getByRole('img', { name: 'NWR +38% over the past year, S&P 500 +11%.' })).toBeTruthy();
    const names = within(within(card).getByRole('list', { name: 'Lines in the chart' })).getAllByRole('listitem').map((item) => item.textContent);
    expect(names).toEqual(['NWR', 'S&P 500']);
    expect((within(card).getByRole('radio', { name: '1Y' }) as HTMLElement).getAttribute('aria-checked')).toBe('true');
  });

  it('changes the figure, the index line and the chart with the span', () => {
    render(<HowItIsDoingCard symbol="NWR" indexName="S&P 500" views={doingViews('NWR', NWR, 'S&P 500', INDEX)} />);
    fireEvent.click(screen.getByRole('radio', { name: '3M' }));
    expect(screen.getByText('Past 3 months')).toBeTruthy();
    // 122 to 138 is +13%; 5400 to 5550 is +3%.
    expect(screen.getByText('+13%')).toBeTruthy();
    expect(screen.getByText('S&P 500 +3%, so 10 points ahead')).toBeTruthy();
    expect(screen.queryByText('Past year')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: '1M' }));
    // 135 to 138 is +2%; 5500 to 5550 is +1%.
    expect(screen.getByText('Past month')).toBeTruthy();
    expect(screen.getByText('S&P 500 +1%, so 1 point ahead')).toBeTruthy();
  });

  it('draws the stock alone, with no index name, when the index was not read', () => {
    render(<HowItIsDoingCard symbol="NWR" indexName="S&P 500" views={doingViews('NWR', NWR, 'S&P 500', null)} />);
    expect(screen.getByText('+38%')).toBeTruthy();
    expect(screen.queryByText(/S&P 500/)).toBeNull();
    expect(screen.getByRole('img', { name: 'NWR +38% over the past year.' })).toBeTruthy();
  });

  it('has no switch when only one span is covered', () => {
    const listed = steps(weekdays('2026-11-02', '2026-12-23'), 20, [['2026-11-23', 22]]);
    render(<HowItIsDoingCard symbol="KSL" indexName="S&P 500" views={doingViews('KSL', listed, 'S&P 500', null)} />);
    expect(screen.getByText('Past month')).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });
});

describe('reading the closes for the card', () => {
  it('asks for five years of the stock and of the S&P 500 for a US stock', async () => {
    mocks.closes.mockImplementation(async (symbol: string) => (symbol === '^GSPC' ? INDEX : NWR));
    render(await HowItIsDoing({ symbol: 'NWR' }));
    expect(mocks.closes.mock.calls.map((call) => [call[0], call[1]])).toEqual([['NWR', '5y'], ['^GSPC', '5y']]);
    expect(screen.getByText('S&P 500 +11%, so 27 points ahead')).toBeTruthy();
  });

  it('sets an Australian stock beside the ASX 200', async () => {
    mocks.closes.mockImplementation(async (symbol: string) => (symbol === '^AXJO' ? INDEX : NWR));
    render(await HowItIsDoing({ symbol: 'HGD.AX' }));
    expect(mocks.closes.mock.calls.map((call) => call[0])).toEqual(['HGD.AX', '^AXJO']);
    expect(screen.getByText('ASX 200 +11%, so 27 points ahead')).toBeTruthy();
  });

  it('says the closes could not be read, and draws no chart, when the read did not come back', async () => {
    mocks.closes.mockResolvedValue(null);
    render(await HowItIsDoing({ symbol: 'NWR' }));
    expect(screen.getByText('Its daily closes could not be read just now, so the chart is missing, not empty.')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('keeps the stock when only the index read fails', async () => {
    mocks.closes.mockImplementation(async (symbol: string) => {
      if (symbol === '^GSPC') throw new Error('made-up outage');
      return NWR;
    });
    render(await HowItIsDoing({ symbol: 'NWR' }));
    expect(screen.getByText('+38%')).toBeTruthy();
    expect(screen.queryByText(/S&P 500/)).toBeNull();
  });

  it('draws nothing for a stock listed under a month ago', async () => {
    mocks.closes.mockImplementation(async (symbol: string) => (symbol === '^GSPC' ? INDEX : steps(weekdays('2026-12-14', '2026-12-23'), 20, [])));
    const { container } = render(await HowItIsDoing({ symbol: 'KSL' }));
    expect(container.textContent).toBe('');
  });
});
