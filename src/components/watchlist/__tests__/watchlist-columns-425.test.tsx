// @vitest-environment jsdom
/**
 * Row 425 (audit V4-021, V4-023), the rest after #534: the watchlist table's columns have plain
 * names with their unit and a one-line explanation, and the count tiles appear only once there
 * is something to count, each saying what it counts with one tap.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { WatchlistCounts } from '@/components/watchlist/WatchlistCounts';
import { demoDashboardData } from '@/lib/demo-data';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(cleanup);

const headers = () => Array.from(document.querySelectorAll('thead th'), (th) => [th.textContent?.trim(), th.getAttribute('title')]);

describe('the column names (V4-023)', () => {
  it('are plain words with their unit, each explained', () => {
    installMemoryStorage();
    const { watchlist, signals } = demoDashboardData;
    render(<WatchTriggers rows={watchlist} signals={signals} soloMode={false} />);
    const names = headers().map(([name]) => name);
    expect(names).toEqual(expect.arrayContaining(['Your level', 'Gap, %', 'Alert']));
    for (const gone of ['Target Zone', 'Trigger', 'Hist', 'Vol']) expect(names).not.toContain(gone);
    for (const name of ['Your level', 'Gap, %', 'Alert']) {
      expect(headers().find(([n]) => n === name)?.[1]).toBeTruthy();
    }
    fireEvent.click(screen.getAllByRole('button', { name: /^Show RSI/ })[0]!);
    const details = document.querySelector('[data-watch-detail]:not([hidden])') as HTMLElement;
    for (const name of ['RSI (0-100)', 'MACD trend', 'Volume vs normal, x']) {
      expect(within(details).getByText(name).getAttribute('title')).toBeTruthy();
    }
  });
});

const countNames = () => [...document.querySelectorAll('[data-watch-counts] dt > span:first-child')].map((n) => n.textContent);
const countValue = (name: string) => [...document.querySelectorAll('[data-watch-counts] dt')].find((dt) => dt.firstElementChild?.textContent === name)?.lastElementChild?.textContent;

describe('the count line (V4-021)', () => {
  it('counts only eligible price gaps in Simple view', () => {
    const sample = demoDashboardData.watchlist[0];
    render(<WatchlistCounts simple rows={[
      { ...sample, targetBuyZone: 100, currentPrice: 103, distanceToTarget: 3, levelUnchecked: false },
      { ...sample, targetBuyZone: null, currentPrice: 103, distanceToTarget: 3, levelUnchecked: false },
      { ...sample, targetBuyZone: 100, currentPrice: 103, distanceToTarget: 3, levelUnchecked: true },
      { ...sample, targetBuyZone: 100, currentPrice: 112, distanceToTarget: 12, levelUnchecked: false },
    ]} />);
    expect(countNames()).toEqual(['Watching', 'Near your level', 'Strong']);
    expect(countValue('Watching')).toBe('4');
    expect(countValue('Near your level')).toBe('1');
  });

  it('tags the strong names beside the count: a measured score of 75 or more, never an unscored one', () => {
    const { container } = render(<WatchlistCounts simple rows={[{ scanned: true, signalScore: 78 }, { scanned: true, signalScore: 74 }, { scanned: false, signalScore: 90 }]} />);
    expect(countValue('Strong')).toBe('1');
    expect(container.querySelector('[data-watch-counts] summary')?.textContent).toContain('1 strong');
    expect(container.textContent).toContain('Names with a setup score of 75 or more.');
  });

  it('leads each Simple row with the price gap before Setup', () => {
    const item = { ...demoDashboardData.watchlist[0], targetBuyZone: 100, distanceToTarget: 3 };
    const { container } = render(<WatchTriggers rows={[item]} signals={demoDashboardData.signals} soloMode={false} simple />);
    const row = container.querySelector('[data-watch-list] > li')!;
    expect(row.querySelector('[data-level-gap]')?.textContent).toContain('above');
    expect(row.textContent!.indexOf('above your')).toBeLessThan(row.textContent!.indexOf('Score '));
  });
  it('are not shown for an empty watchlist', () => {
    const { container } = render(<WatchlistCounts rows={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('show once there are names, and each says what it counts on a tap', () => {
    render(
      <WatchlistCounts
        rows={[
          { triggerState: 'approaching', scanned: true, signalScore: 64 },
          { triggerState: 'triggered', scanned: false, signalScore: 0 },
        ]}
      />,
    );
    expect(countNames()).toEqual(['Watching', 'Near your level', 'Strong', 'Approaching', 'Triggered', 'Best setup', 'Scored']);
    const counts = document.querySelector('[data-watch-counts]') as HTMLDetailsElement;
    expect(counts.open).toBe(false);
    // The render draws no prompt: the count line itself is what a reader taps.
    expect(counts.textContent).not.toContain('What these count');
    fireEvent.click(counts.querySelector('summary')!);
    expect(counts.textContent).toContain('Your names that Lyra scans and scores. The rest are priced but not scored.');
    expect(countValue('Scored')).toBe('1');
  });

  it('shows no Best setup for an all-unscored account list, but keeps a measured zero', () => {
    const { rerender } = render(<WatchlistCounts rows={[{ scanned: false, signalScore: 0 }]} />);
    expect(countValue('Best setup')).toBe('-');
    expect(countValue('Scored')).toBe('0');
    rerender(<WatchlistCounts rows={[{ scanned: false, signalScore: 99 }, { scanned: true, signalScore: 0 }]} />);
    expect(countValue('Best setup')).toBe('0');
    expect(countValue('Scored')).toBe('1');
  });
});
