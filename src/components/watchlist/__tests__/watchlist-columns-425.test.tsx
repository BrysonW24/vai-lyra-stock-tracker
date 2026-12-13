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

describe('the count tiles (V4-021)', () => {
  it('counts only eligible price gaps in Simple view', () => {
    const sample = demoDashboardData.watchlist[0];
    render(<WatchlistCounts simple rows={[
      { ...sample, targetBuyZone: 100, currentPrice: 103, distanceToTarget: 3, levelUnchecked: false },
      { ...sample, targetBuyZone: null, currentPrice: 103, distanceToTarget: 3, levelUnchecked: false },
      { ...sample, targetBuyZone: 100, currentPrice: 103, distanceToTarget: 3, levelUnchecked: true },
      { ...sample, targetBuyZone: 100, currentPrice: 112, distanceToTarget: 12, levelUnchecked: false },
    ]} />);
    const tiles = within(screen.getByRole('region', { name: 'Your watchlist in numbers' })).getAllByRole('button');
    expect(tiles.map((tile) => tile.querySelector('[data-tile-label]')?.textContent)).toEqual(['Watching', 'Near your level']);
    expect(tiles[0].textContent).toContain('4');
    expect(tiles[1].textContent).toContain('1');
  });

  it('leads each Simple row with the price gap before Setup', () => {
    const item = { ...demoDashboardData.watchlist[0], targetBuyZone: 100, distanceToTarget: 3 };
    const { container } = render(<WatchTriggers rows={[item]} signals={demoDashboardData.signals} soloMode={false} simple />);
    const row = container.querySelector('[data-watch-list] [data-watch-row]')!;
    expect(row.querySelector('[data-level-gap]')?.textContent).toContain('above');
    expect(row.textContent!.indexOf('Level gap')).toBeLessThan(row.textContent!.indexOf('Setup'));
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
    const strip = screen.getByRole('region', { name: 'Your watchlist in numbers' });
    const tiles = within(strip).getAllByRole('button');
    expect(tiles.map((tile) => tile.querySelector('[data-tile-label]')?.textContent)).toEqual(['Watching', 'Approaching', 'Triggered', 'Best setup', 'Scored']);
    fireEvent.click(tiles[4]!);
    expect(screen.getByRole('note').textContent).toBe('Your names that Lyra scans and scores. The rest are priced but not scored.');
    expect(tiles[4]!.textContent).toContain('1');
  });

  it('shows no Best setup for an all-unscored account list, but keeps a measured zero', () => {
    const { rerender } = render(<WatchlistCounts rows={[{ scanned: false, signalScore: 0 }]} />);
    const tile = () => screen.getByText('Best setup').closest('button')!;
    expect(tile().textContent).toContain('-');
    expect(screen.getByText('Scored').closest('button')?.textContent).toContain('0');
    rerender(<WatchlistCounts rows={[{ scanned: false, signalScore: 99 }, { scanned: true, signalScore: 0 }]} />);
    expect(tile().textContent).toContain('0');
    expect(tile().textContent).not.toContain('99');
    expect(screen.getByText('Scored').closest('button')?.textContent).toContain('1');
  });
});
