// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { addLocalWatchItem } from '@/lib/local-watchlist';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { TickerMonthPrice } from '../TickerMonthPrice';

const histories = vi.hoisted(() => ({ use: vi.fn() }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: histories.use }));

const series = { currency: 'AUD', points: [{ date: '2026-11-13', value: 45 }, { date: '2026-12-11', value: 47 }] };

beforeEach(() => {
  installMemoryStorage();
  histories.use.mockReset().mockReturnValue(() => ({ splits: [] }));
});
afterEach(cleanup);

it('shows the source and opens the table of dated prices in the quoted currency', () => {
  render(<TickerMonthPrice symbol="BHP.AX" series={series} />);
  expect(screen.getByText(/Yahoo Finance/)).toBeTruthy();
  fireEvent.click(screen.getByText('Show as table'));
  expect(screen.getByRole('columnheader', { name: 'Price (AUD)' })).toBeTruthy();
  expect(screen.getByRole('cell', { name: 'A$47.00' })).toBeTruthy();
});

it('reports unavailable history without drawing a chart', () => {
  render(<TickerMonthPrice symbol="BHP.AX" />);
  expect(screen.getByText('Daily price history is unavailable here.')).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
});

it('labels the checked account level without claiming the stock traded there', () => {
  render(<TickerMonthPrice symbol="BHP.AX" series={series} accountLevel={55} />);
  expect(screen.getByRole('img').getAttribute('aria-label')).toContain('between A$45.00 and A$47.00');
  expect(screen.getByText('Watch level A$55.00. Shown as a dashed line.')).toBeTruthy();
  expect(histories.use).toHaveBeenLastCalledWith([]);
});

it('keeps a level off a chart in a different currency', () => {
  render(<TickerMonthPrice symbol="BHP.AX" series={{ ...series, currency: 'USD' }} accountLevel={55} />);
  expect(screen.queryByText(/Watch level/)).toBeNull();
});

it('checks a local price rule against split history before drawing it', () => {
  addLocalWatchItem({ symbol: 'BHP.AX', targetBuyPrice: 50 });
  render(<TickerMonthPrice symbol="BHP.AX" series={series} solo />);
  expect(histories.use).toHaveBeenLastCalledWith(['BHP.AX']);
  expect(screen.getByText('Watch level A$50.00. Shown as a dashed line.')).toBeTruthy();
});

it('keeps an unchecked local level off the chart and shows the reason', () => {
  addLocalWatchItem({ symbol: 'BHP.AX', targetBuyPrice: 50 });
  histories.use.mockReturnValue(() => null);
  render(<TickerMonthPrice symbol="BHP.AX" series={series} solo />);
  expect(screen.queryByText(/Watch level/)).toBeNull();
  expect(screen.getByText(/share split history is unavailable/)).toBeTruthy();
});

it('does not read split history for a score-only local rule', () => {
  addLocalWatchItem({ symbol: 'BHP.AX', targetSignalScore: 65 });
  render(<TickerMonthPrice symbol="BHP.AX" series={series} solo />);
  expect(histories.use).toHaveBeenLastCalledWith([]);
  expect(screen.queryByText(/Watch level/)).toBeNull();
});
