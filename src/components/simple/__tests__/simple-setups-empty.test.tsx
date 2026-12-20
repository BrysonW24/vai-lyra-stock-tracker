// @vitest-environment jsdom
/**
 * "Setups turning up" with nothing to add (home-widgets-extras.html draws the empty card): it says
 * which, in the same day words as its count, instead of vanishing. With no real scored row at all
 * (examples only), neither line would be true, so the card is still left out.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { demoDashboardData } from '@/lib/demo-data';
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

it('says there is no strong setup, on the session day the count would use', () => {
  render(<SimpleSetups data={account([sig('AAA', 52, 'no_signal')])} />);
  expect(screen.getByRole('heading', { name: 'Setups turning up' })).toBeTruthy();
  expect(screen.getByText('No strong setups on Friday')).toBeTruthy();
});

it('says "today" while the session is still open', () => {
  render(<SimpleSetups data={account([sig('AAA', 52, 'no_signal', { priceFinal: false })])} />);
  expect(screen.getByText('No strong setups today')).toBeTruthy();
});

it('says every strong setup is already on the watchlist, rather than none exist', () => {
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup'), sig('BBB', 40, 'no_signal')], ['AAA'])} />);
  expect(screen.getByText('All on your watchlist')).toBeTruthy();
  expect(screen.queryByText(/No strong setups/)).toBeNull();
});

it('is still left out when every row is an example', () => {
  const { container } = render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup', { sample: true })])} />);
  expect(container.textContent).toBe('');
});

it('still lists the strong setups the reader does not watch, with the count on the same day', () => {
  render(<SimpleSetups data={account([sig('AAA', 90, 'strong_setup'), sig('BBB', 82, 'strong_setup')])} />);
  expect(screen.getByText('2 strong on Friday')).toBeTruthy();
  expect(screen.getByText('AAA')).toBeTruthy();
});

it('counts every strong setup in the scan, as Scores at a glance and the Daily brief do, while it lists three', () => {
  const strong = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE'].map((symbol, index) => sig(symbol, 95 - index, 'strong_setup'));
  render(<SimpleSetups data={account([...strong, sig('FFF', 60, 'watchlist_setup')])} />);
  expect(screen.getByText('5 strong on Friday')).toBeTruthy();
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
});
