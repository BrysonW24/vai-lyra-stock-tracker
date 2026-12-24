// @vitest-environment jsdom
/**
 * "Setups turning up" with nothing to add (home-widgets-extras.html draws the empty card): it says
 * which, in the same day words as its count, instead of vanishing. With no real scored row at all
 * (examples only), neither line would be true, so the card is still left out.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { buildDailyBrief } from '@/lib/daily-brief';
import { demoDashboardData } from '@/lib/demo-data';
import { demoMarketContext } from '@/lib/market-context';
import type { DashboardData, SignalRow, SignalStatus, WatchlistRow } from '@/types/scanner';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(cleanup);

const base = demoDashboardData.signals[0]!;
const sig = (symbol: string, score: number, status: SignalStatus, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...base, symbol, companyName: `${symbol} Inc`, score, status, sample: false, priceFinal: true, priceDay: '2026-12-11', ...extra,
});
const watched = (symbol: string): WatchlistRow => ({ ...demoDashboardData.watchlist[0]!, symbol, companyName: symbol });
const account = (signals: SignalRow[], watch: string[] = []): DashboardData =>
  ({ ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', signals, watchlist: watch.map(watched) }) as DashboardData;

it('says there is none, on the session day the count would use, without the word strong', () => {
  render(<SimpleSetups data={account([sig('AAA', 52, 'no_signal')])} />);
  expect(screen.getByRole('heading', { name: 'Setups turning up' })).toBeTruthy();
  expect(screen.getByText('None on Friday')).toBeTruthy();
  expect(screen.queryByText(/strong/i)).toBeNull();
});

it('says "today" while the session is still open', () => {
  render(<SimpleSetups data={account([sig('AAA', 52, 'no_signal', { priceFinal: false })])} />);
  expect(screen.getByText('None today')).toBeTruthy();
});

it('says every strong setup is already on the watchlist, rather than none exist', () => {
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup'), sig('BBB', 40, 'no_signal')], ['AAA'])} />);
  expect(screen.getByText('All on your watchlist')).toBeTruthy();
  expect(screen.queryByText(/^None /)).toBeNull();
});

it('is still left out when every row is an example', () => {
  const { container } = render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup', { sample: true })])} />);
  expect(container.textContent).toBe('');
});

it('still lists the strong setups the reader does not watch, with the count on the same day', () => {
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup'), sig('BBB', 82, 'strong_setup')])} />);
  expect(screen.getByText('2 on Friday')).toBeTruthy();
  expect(screen.getByText('AAA')).toBeTruthy();
});

it('counts every strong setup in the scan, as the Daily brief does, while it lists three', () => {
  const strong = Array.from({ length: 17 }, (_, index) => sig(`S${index}`, 100 - index, 'strong_setup'));
  const data = account([...strong, sig('WAT', 60, 'watchlist_setup')]);
  render(<SimpleSetups data={data} />);
  expect(screen.getByText('17 on Friday')).toBeTruthy();
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
});

it('leaves a row kept from the authored sample out of the count, and gives the number the Daily brief gives', () => {
  // A guest whose live recompute failed keeps the authored sample rows beside the real ones.
  const data = account([sig('AAA', 90, 'strong_setup'), sig('BBB', 82, 'strong_setup'), sig('OLD', 95, 'strong_setup', { sample: true })]);
  render(<SimpleSetups data={data} />);
  expect(screen.getByText('2 on Friday')).toBeTruthy();
  expect(screen.queryByText('OLD')).toBeNull();
  expect(buildDailyBrief(data, demoMarketContext).headline).toContain('2 strong setups');
});
