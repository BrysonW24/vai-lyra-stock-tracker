// @vitest-environment jsdom
/**
 * A row on Today's scan leads with the price and the day's move (the founder, 24 Dec 2026); the score
 * is on the opened name. The rows here are the shape Production serves: mode 'supabase', a stored scan
 * row, and one whose day change was never stored.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RadarList } from '@/components/radar/RadarList';
import { MOVE_NOT_READ, rowMove } from '@/components/radar/words';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow, SignalStatus } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => '/radar',
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  installMemoryStorage();
  window.history.replaceState(null, '', '/radar');
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no network in this test'))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const base = demoDashboardData.signals[0];
/** A stored scan row for a made-up US company. 10 Dec 2026 is a Thursday. */
const stored = (symbol: string, score: number, status: SignalStatus, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...base,
  symbol,
  companyName: `${symbol} Robotics`,
  score,
  status,
  scoreDelta: 0,
  close: 84.1,
  priceChange1d: 1.84,
  dayChangeUnread: undefined,
  priceDay: '2026-12-10',
  priceFinal: true,
  sample: false,
  scoredOn: 'hourly',
  lastUpdated: '2026-12-10T21:05:00Z',
  ...extra,
});

const SIGNALS: SignalRow[] = [
  stored('NWRX', 91, 'strong_setup'),
  stored('KSLX', 77, 'watchlist_setup', { close: 31.2, priceChange1d: -0.42 }),
  // The stored signal carried no day change: 0 here is a placeholder, not a flat day.
  stored('QTMX', 63, 'no_signal', { priceChange1d: 0, dayChangeUnread: true }),
  stored('FLTX', 41, 'no_signal', { priceChange1d: 0 }),
];

const draw = (props: Partial<Parameters<typeof RadarList>[0]> = {}) =>
  render(
    <RadarList signals={SIGNALS} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo={false} mode="supabase" readAt="2026-12-10T21:05:00Z" readToday={false} {...props} />,
  );

const rowOf = (symbol: string) => screen.getByText(symbol, { selector: '.truncate' }).closest('li') as HTMLElement;

describe("a row on Today's scan", () => {
  it('leads with the price over the day and its move, and carries no score', () => {
    draw();
    const up = rowOf('NWRX');
    expect(within(up).getByText('$84.10')).toBeTruthy();
    expect(within(up).getByText('+1.8% Thu').className).toContain('text-positive');
    const down = rowOf('KSLX');
    expect(within(down).getByText('$31.20')).toBeTruthy();
    expect(within(down).getByText('-0.4% Thu').className).toContain('text-negative');
    // The list is still in score order, but no row says a score.
    expect([...document.querySelectorAll('li > button .truncate')].map((ticker) => ticker.textContent)).toEqual(['NWRX', 'KSLX', 'QTMX', 'FLTX']);
    for (const signal of SIGNALS) expect(rowOf(signal.symbol).textContent).not.toContain(String(signal.score));
  });

  it('says a move that was not stored was not read, and never calls it flat', () => {
    draw();
    const unread = rowOf('QTMX');
    expect(within(unread).getByText('$84.10')).toBeTruthy();
    expect(within(unread).getByText(MOVE_NOT_READ)).toBeTruthy();
    expect(unread.textContent).not.toMatch(/0\.0%/);
    // A day that really was flat says so.
    expect(within(rowOf('FLTX')).getByText('+0.0% Thu')).toBeTruthy();
  });

  it('says "today" while the session is still open', () => {
    draw({ signals: [stored('NWRX', 91, 'strong_setup', { priceFinal: false })] });
    expect(within(rowOf('NWRX')).getByText('+1.8% today')).toBeTruthy();
  });

  it('shows the score once the row is opened', () => {
    draw();
    fireEvent.click(within(rowOf('NWRX')).getByRole('button'));
    expect(screen.getByRole('heading', { level: 1, name: 'NWRX' })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Why NWRX scored 91' })).getAllByText('91').length).toBeGreaterThan(0);
  });

  it('gives an example beside real rows no price and no move', () => {
    draw({ signals: [...SIGNALS, stored('SMPX', 30, 'no_signal', { sample: true })] });
    const example = rowOf('SMPX');
    expect(example.textContent).not.toContain('$');
    expect(example.textContent).not.toContain('%');
  });
});

describe('rowMove', () => {
  const row = stored('NWRX', 91, 'strong_setup');
  it('names the row\'s own session, in short', () => {
    expect(rowMove(row, 'supabase')).toEqual({ text: '+1.8% Thu', tone: 'up' });
    expect(rowMove({ ...row, priceDay: '2026-12-11' }, 'supabase')?.text).toBe('+1.8% Fri');
    expect(rowMove({ ...row, priceFinal: false }, 'solo')?.text).toBe('+1.8% today');
  });
  it('gives an example its move with no day, and only where examples are the whole list', () => {
    expect(rowMove({ ...row, sample: true }, 'demo')).toEqual({ text: '+1.8%', tone: 'up' });
    expect(rowMove({ ...row, sample: true }, 'supabase')).toBeNull();
  });
  it('never turns a missing move into a figure', () => {
    for (const priceChange1d of [Number.NaN, Number.POSITIVE_INFINITY, -100]) expect(rowMove({ ...row, priceChange1d }, 'supabase')).toEqual({ text: MOVE_NOT_READ, tone: 'flat' });
    expect(rowMove({ ...row, priceChange1d: 0, dayChangeUnread: true }, 'supabase')).toEqual({ text: MOVE_NOT_READ, tone: 'flat' });
  });
});
