// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AheadOrBehind } from '../AheadOrBehind';
import type { Closes } from '../how-it-is-doing';

const mocks = vi.hoisted(() => ({ closes: vi.fn(), line: vi.fn(), sector: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('@/lib/market/daily-closes', () => ({ readDailyCloses: mocks.closes }));
vi.mock('@/lib/market/sector-line', async (load) => ({ ...(await load<typeof import('@/lib/market/sector-line')>()), readSectorLine: mocks.line }));
vi.mock('@/lib/market/sectors', async (load) => ({ ...(await load<typeof import('@/lib/market/sectors')>()), sectorOf: mocks.sector }));

const DAYS: string[] = [];
for (let at = Date.UTC(2025, 5, 2); at <= Date.UTC(2026, 11, 23); at += 86_400_000) {
  const day = new Date(at);
  if (day.getUTCDay() % 6 !== 0) DAYS.push(day.toISOString().slice(0, 10));
}
const steps = (start: number, turn: string, after: number, dates = DAYS): Closes => ({ dates, closes: dates.map((day) => (day > turn ? after : start)), lastDayFinished: true });
// Made-up names. Over six months the stock is up 28.4%, its sector 17.2% and its index 9%; the last three months hold all of it.
const STOCK = steps(100, '2026-12-01', 128.4);
const FUND = { ...steps(200, '2026-10-01', 234.4), symbol: 'XLK', label: 'Technology sector fund (XLK)' };
const INDEX = steps(5000, '2026-10-01', 5450);
const show = async (symbol = 'NWR') => render(<>{await AheadOrBehind({ symbol })}</>);
const card = () => screen.getByRole('region', { name: 'Ahead or behind' });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.closes.mockImplementation(async (symbol: string) => (symbol.startsWith('^') ? INDEX : STOCK));
  mocks.line.mockResolvedValue(FUND);
  mocks.sector.mockReturnValue({ id: 'technology', name: 'Technology', from: 'wikipedia' });
});
afterEach(cleanup);

describe('the Ahead or behind card', () => {
  it('opens on its sector over six months, named by its result', async () => {
    await show();
    expect(within(card()).getByText('Ahead of the technology fund')).toBeTruthy();
    expect(within(card()).getByText('+9.6%')).toBeTruthy();
    expect(within(card()).getByText('Did better in 1 of the 6 months')).toBeTruthy();
    expect(within(card()).getByRole('img', { name: 'NWR is 9.6% ahead of the technology fund, over 6 months. Did better in 1 of the 6 months.' })).toBeTruthy();
    expect(within(card()).getByText(/Yahoo Finance daily closes, to 23 Dec 2026/)).toBeTruthy();
    expect(mocks.line).toHaveBeenCalledWith('NWR', '5y');
  });

  it('changes to the index, and to another span, and keeps the span when the line changes', async () => {
    await show();
    fireEvent.click(screen.getByRole('radio', { name: '3M' }));
    fireEvent.click(screen.getByRole('radio', { name: 'S&P 500' }));
    expect(screen.getByText('Ahead of the S&P 500')).toBeTruthy();
    expect(screen.getByText('+17.8%')).toBeTruthy();
    expect(screen.getByText('over 3 months')).toBeTruthy();
    // The switch and the list below still name the sector, so its credit stays.
    expect(screen.getByRole('link', { name: 'Wikipedia' })).toBeTruthy();
  });

  it('opens the months and each line on its own from one press', async () => {
    await show();
    const details = screen.getByTestId('ticker-lead-details');
    expect(details.className.split(' ')).toContain('hidden');
    fireEvent.click(screen.getByRole('button', { name: 'Month by month' }));
    expect(details.className.split(' ')).not.toContain('hidden');
    expect(within(details).getByText('To 23 Dec')).toBeTruthy();
    expect(within(details).getByText('Technology sector fund (XLK)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide the details' }));
    expect(details.className.split(' ')).toContain('hidden');
  });

  it('credits the list the sector came from, and its licence', async () => {
    await show();
    expect(screen.getByRole('link', { name: 'Wikipedia' }).getAttribute('href')).toContain('S%26P_500');
    expect(screen.getByRole('link', { name: 'CC BY-SA 4.0' }).getAttribute('href')).toBe('https://creativecommons.org/licenses/by-sa/4.0/');
  });

  it('credits an ASX name to the ASX list, and calls its sector line an index', async () => {
    mocks.sector.mockReturnValue({ id: 'health', name: 'Health', from: 'wikipedia' });
    mocks.line.mockResolvedValue({ ...FUND, symbol: '^AXHJ', label: 'ASX 200 health index' });
    await show('HGD.AX');
    expect(screen.getByText('Ahead of the ASX health index')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'ASX 200' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Wikipedia' }).getAttribute('href')).toContain('ASX_200');
  });

  it('does not credit Wikipedia for a sector read from an SEC code', async () => {
    mocks.sector.mockReturnValue({ id: 'technology', name: 'Technology', from: 'sec' });
    await show();
    expect(screen.queryByRole('link', { name: 'Wikipedia' })).toBeNull();
    expect(screen.getByText('Sector: its SEC industry code')).toBeTruthy();
  });

  it('says when the sector was set by hand', async () => {
    mocks.sector.mockReturnValue({ id: 'technology', name: 'Technology', from: 'hand' });
    await show();
    expect(screen.queryByRole('link', { name: 'Wikipedia' })).toBeNull();
    expect(screen.getByText('Sector: set by Lyra')).toBeTruthy();
  });

  it('shows only the index, and says why, for a name with no sector', async () => {
    mocks.sector.mockReturnValue(null);
    await show();
    expect(screen.getByText('Ahead of the S&P 500')).toBeTruthy();
    expect(screen.getByText('No sector is on file for this name, so only the index is shown.')).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'S&P 500' })).toBeNull();
    expect(mocks.line).not.toHaveBeenCalled();
  });

  it('says the sector did not load, draws nothing in its place, tries again, and still has the index', async () => {
    mocks.line.mockRejectedValue(new Error('made-up outage'));
    await show();
    expect(screen.getByText('Sector prices did not load.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Wikipedia' })).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('radio', { name: 'S&P 500' }));
    expect(screen.getByText('+17.8%')).toBeTruthy();
    const rows = within(screen.getByTestId('ticker-lead-details')).getAllByRole('listitem').map((row) => row.textContent);
    expect(rows).toContain('Technology sector fund (XLK)No figureIts prices did not load');
  });

  it('never shows the price source\'s own code for an ASX sector that did not load', async () => {
    mocks.sector.mockReturnValue({ id: 'health', name: 'Health', from: 'wikipedia' });
    mocks.line.mockResolvedValue(null);
    await show('HGD.AX');
    fireEvent.click(screen.getByRole('radio', { name: 'ASX 200' }));
    expect(screen.getByText('ASX 200 health index')).toBeTruthy();
    expect(document.body.textContent).not.toContain('^AX');
  });

  it('says there is nothing to compare yet on a first day', async () => {
    mocks.closes.mockImplementation(async (symbol: string) => (symbol.startsWith('^') ? INDEX : steps(20, '2027-01-01', 20, ['2026-12-23'])));
    await show('KSL');
    expect(screen.getByText('No prices to compare yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Find another name' }).getAttribute('href')).toBe('/radar');
    expect(screen.getByRole('link', { name: 'Wikipedia' })).toBeTruthy();
  });

  it('is left out when its own closes did not come back, which the card above says', async () => {
    mocks.closes.mockResolvedValue(null);
    const { container } = await show();
    expect(container.textContent).toBe('');
  });
});
