// @vitest-environment jsdom
/**
 * "Ones to watch" with none, and its count (home-v3.html, the founder's yes on 24 Dec 2026): a quiet day
 * says so and offers the radar, never an empty box; the list failing to read says that; and with no real
 * scored row at all (examples only) neither would be true, so the card is left out.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { buildDailyBrief } from '@/lib/daily-brief';
import { demoDashboardData } from '@/lib/demo-data';
import { demoMarketContext } from '@/lib/market-context';
import type { DashboardData, PortfolioHolding, SignalRow, SignalStatus, WatchlistRow } from '@/types/scanner';

// A closed session goes by its weekday for a week and by its date after that, so these days are read soon after.
beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-14T02:00:00Z'), toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(cleanup);

const base = demoDashboardData.signals[0]!;
/** A row read on daily bars with one reason to watch it: its volume is twice its usual. */
const sig = (symbol: string, score: number, status: SignalStatus, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...base, symbol, companyName: `${symbol} Inc`, score, status, sample: false, priceFinal: true, priceDay: '2026-12-11', scoredOn: 'daily', volumeRatio: 2, distanceFromLow: 30, priceVsSma50: -4, ...extra,
});
const watched = (symbol: string): WatchlistRow => ({ ...demoDashboardData.watchlist[0]!, symbol, companyName: symbol });
const holding = (symbol: string): PortfolioHolding => ({ ...demoDashboardData.portfolio[0]!, symbol });
const account = (signals: SignalRow[], watch: string[] = [], held: string[] = []): DashboardData =>
  ({ ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', signals, watchlist: watch.map(watched), portfolio: held.map(holding) }) as DashboardData;
/** The rows that are names, without the card's last row, which opens the radar. */
const names = () => screen.getAllByRole('listitem').filter((row) => !within(row).queryByText(/^(Open radar|Ask about this)$/));

it('says nothing is new to watch on a quiet day, and offers the radar', () => {
  render(<SimpleSetups data={account([sig('AAA', 52, 'no_signal')])} />);
  const card = screen.getByRole('region', { name: 'Ones to watch' });
  expect(within(card).getByText('Nothing new to watch today')).toBeTruthy();
  expect(within(card).getByRole('link', { name: 'Open radar' }).getAttribute('href')).toBe('/radar');
  expect(within(card).queryByRole('listitem')).toBeNull();
  expect(card.textContent).not.toMatch(/strong/i);
});

it('says the same when every one is already on the watchlist: none of them is new', () => {
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup'), sig('BBB', 40, 'no_signal')], ['AAA'])} />);
  expect(screen.getByText('Nothing new to watch today')).toBeTruthy();
  expect(screen.queryByText('AAA')).toBeNull();
});

it('leaves out a name the reader holds, as well as one they watch', () => {
  render(<SimpleSetups data={account([sig('AAA', 95, 'strong_setup'), sig('BBB', 90, 'strong_setup'), sig('CCC', 85, 'strong_setup')], ['BBB'], ['AAA'])} />);
  expect(names().map((row) => within(row).getByRole('link').getAttribute('href'))).toEqual(['/tickers/CCC']);
  expect(screen.getByText('1 on Friday')).toBeTruthy();
});

it('says the same when no strong setup has a reason to show', () => {
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup', { volumeRatio: 1 })])} />);
  expect(screen.getByText('Nothing new to watch today')).toBeTruthy();
  expect(screen.queryByText('AAA')).toBeNull();
});

it('says the prices did not load, never that the day is quiet, when only the hourly scan is there to read', () => {
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup', { scoredOn: undefined }), sig('BBB', 40, 'no_signal')])} />);
  expect(screen.getByRole('heading', { name: 'Ones to watch' })).toBeTruthy();
  const said = screen.getByRole('alert').textContent?.replace(/\u00a0/g, ' ') ?? '';
  expect(said).toContain("The day's prices did not load just now.");
  expect(screen.queryByText('Nothing new to watch today')).toBeNull();
  expect(screen.queryByText('AAA')).toBeNull();
  expect(screen.getByRole('link', { name: 'Open radar' }).getAttribute('href')).toBe('/radar');
});

it('never calls a day quiet when no name was read on the day\'s prices, though none of them is a strong setup', () => {
  render(<SimpleSetups data={account([sig('AAA', 52, 'no_signal', { scoredOn: undefined }), sig('BBB', 40, 'no_signal', { scoredOn: undefined })])} />);
  expect(screen.getByRole('alert').textContent?.replace(/\u00a0/g, ' ')).toContain("The day's prices did not load just now.");
  expect(screen.queryByText('Nothing new to watch today')).toBeNull();
});

it('says how many were checked on a quiet day, and how many could not be', () => {
  render(<SimpleSetups data={account([sig('AAA', 52, 'no_signal'), sig('BBB', 50, 'no_signal'), sig('CCC', 40, 'no_signal', { scoredOn: undefined })])} />);
  expect(screen.getByText('Nothing new to watch today')).toBeTruthy();
  expect(screen.getByText('2 names checked, 1 more could not be')).toBeTruthy();
});

it('adds no such line when every name was checked', () => {
  render(<SimpleSetups data={account([sig('AAA', 52, 'no_signal')])} />);
  expect(screen.queryByText(/could not be/)).toBeNull();
});

it('lists the names it has reasons for when only some rows are the hourly scan', () => {
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup', { scoredOn: undefined }), sig('BBB', 82, 'strong_setup')])} />);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(names().map((row) => within(row).getByRole('link').getAttribute('href'))).toEqual(['/tickers/BBB']);
});

it('says the list could not be read, and that nothing has changed, when scores are unavailable', () => {
  render(<SimpleSetups data={{ ...account([sig('AAA', 90, 'strong_setup')]), unavailable: true }} />);
  expect(screen.getByRole('heading', { name: 'Ones to watch' })).toBeTruthy();
  // The kit keeps a sentence's last words on one line with a no-break space, so the words are read with plain spaces.
  const said = screen.getByRole('alert').textContent?.replace(/\u00a0/g, ' ') ?? '';
  expect(said).toContain('The list could not be read just now.');
  expect(said).toContain('Nothing here has changed.');
  expect(said).toContain('Try again in a minute.');
  expect(screen.queryByText('AAA')).toBeNull();
});

it('is still left out when every row is an example', () => {
  const { container } = render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup', { sample: true })])} />);
  expect(container.textContent).toBe('');
});

it('carries its name, and counts the ones to watch on the day the session closed', () => {
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup'), sig('BBB', 82, 'strong_setup')])} />);
  expect(screen.getByRole('heading', { name: 'Ones to watch' })).toBeTruthy();
  expect(screen.getByText('2 on Friday')).toBeTruthy();
  expect(names()).toHaveLength(2);
});

it('says "today" in the count while the session is still open', () => {
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup', { priceFinal: false, scoredDay: '2026-12-10' })])} />);
  expect(screen.getByText('1 today')).toBeTruthy();
});

it('counts every one it has a reason for, while it lists three', () => {
  const strong = Array.from({ length: 17 }, (_, index) => sig(`S${index}`, 100 - index, 'strong_setup'));
  // The Daily brief counts strong setups. This card counts the ones with a reason to show, so it can be fewer.
  const data = account([...strong, sig('PLAIN', 79, 'strong_setup', { volumeRatio: 1 }), sig('WAT', 60, 'watchlist_setup')]);
  render(<SimpleSetups data={data} />);
  expect(screen.getByText('17 on Friday')).toBeTruthy();
  expect(names()).toHaveLength(3);
  expect(buildDailyBrief(data, demoMarketContext).headline).toContain('18 strong setups');
});

it('leaves the names the reader already watches out of the count, so it matches the list', () => {
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup'), sig('BBB', 82, 'strong_setup'), sig('CCC', 80, 'strong_setup')], ['AAA'])} />);
  expect(screen.getByText('2 on Friday')).toBeTruthy();
  expect(names().map((row) => within(row).getByRole('link').getAttribute('href'))).toEqual(['/tickers/BBB', '/tickers/CCC']);
});

it('leaves a row kept from the authored sample out of the list and the count', () => {
  // A guest whose live recompute failed keeps the authored sample rows beside the real ones.
  const data = account([sig('AAA', 90, 'strong_setup'), sig('BBB', 82, 'strong_setup'), sig('OLD', 95, 'strong_setup', { sample: true })]);
  render(<SimpleSetups data={data} />);
  expect(screen.getByText('2 on Friday')).toBeTruthy();
  expect(screen.queryByText('OLD')).toBeNull();
  expect(buildDailyBrief(data, demoMarketContext).headline).toContain('2 strong setups');
});

it('names a day over the list only when every name on it is from that day', () => {
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup'), sig('BBB', 80, 'strong_setup', { priceDay: '2026-12-10' })])} />);
  expect(screen.getByText('2 names')).toBeTruthy();
  expect(screen.queryByText(/^2 on/)).toBeNull();
});

it("does not date the list by a name that is not on it", () => {
  // A newer close elsewhere in the scan says nothing about when this name's figures are from.
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup', { priceDay: '2026-12-10' }), sig('BBB', 40, 'no_signal', { volumeRatio: 1 })])} />);
  expect(screen.getByText('1 on Thursday')).toBeTruthy();
});
