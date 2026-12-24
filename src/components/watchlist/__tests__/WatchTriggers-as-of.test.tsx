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

describe("where an opened row's readings come from", () => {
  const scan = (extra: Partial<SignalRow> = {}) => [{ symbol: 'MSFT', scoredDay: '2026-12-11', ...extra }] as unknown as SignalRow[];
  const lines = (container: HTMLElement) => [...container.querySelectorAll('[data-readings-from]')].map((line) => line.textContent);
  const open = (signals: SignalRow[], extra: Partial<WatchlistRow> = {}) => render(<WatchTriggers rows={[row(extra)]} signals={signals} soloMode={false} />).container;

  it('names Yahoo Finance and the last day counted, on the phone row and in the table', () => {
    const words = 'Worked out by Lyra from Yahoo Finance prices to Fri 11 Dec';
    expect(lines(open(scan()))).toEqual([words, words]);
  });

  it('gives the source alone when the scan row has no day, never a guessed one', () => {
    expect(new Set(lines(open(scan({ scoredDay: null }))))).toEqual(new Set(['Worked out by Lyra from Yahoo Finance prices']));
  });

  it('says nothing for an example row, a name with no scan row, or one not scanned', () => {
    expect(lines(open(scan({ sample: true })))).toEqual([]);
    cleanup();
    expect(lines(open([]))).toEqual([]);
    cleanup();
    expect(lines(open(scan(), { scanned: false }))).toEqual([]);
    cleanup();
    // Scanned, but no reading came back: three dashes were not worked out from anything.
    expect(lines(open(scan(), { rsi: Number.NaN, macdHistogram: Number.NaN, volumeRatio: Number.NaN }))).toEqual([]);
  });
});
