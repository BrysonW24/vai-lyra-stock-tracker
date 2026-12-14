// @vitest-environment jsdom
/** While the session is open a watchlist score is a finished day's beside a live price: it carries the as-of mark. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import type { SignalRow, WatchlistRow } from '@/types/scanner';

// An account row carries Remove, which reads the page again.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(cleanup);

const row = (extra: Partial<WatchlistRow>) =>
  ({
    id: 'w1', symbol: 'MSFT', companyName: 'Microsoft', category: 'Tracked', targetBuyZone: 400, currentPrice: 410, distanceToTarget: 2.4,
    signalScore: 80, scoreDelta: 3, signalStatus: 'strong_setup', triggerState: 'approaching', targetSignalScore: 60,
    rsi: 45, macdHistogram: 0.1, volumeRatio: 1.1, alertStatus: 'none', ...extra,
  }) as unknown as WatchlistRow;

describe('WatchTriggers as-of mark', () => {
  it('marks the score "as of Wed 9 Dec" while the session is open', () => {
    render(<WatchTriggers rows={[row({ scoreOpen: true, scoredThrough: '2026-12-09' })]} signals={[] as SignalRow[]} soloMode={false} />);
    expect(screen.getAllByTestId('as-of-mark').length).toBeGreaterThan(0);
    expect(screen.getAllByText('as of Wed 9 Dec').length).toBeGreaterThan(0);
  });

  it('shows no mark once the session has closed', () => {
    render(<WatchTriggers rows={[row({})]} signals={[] as SignalRow[]} soloMode={false} />);
    expect(screen.queryAllByTestId('as-of-mark')).toEqual([]);
  });
});
