// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { demoDashboardData } from '@/lib/demo-data';
import type { WatchlistRow } from '@/types/scanner';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(cleanup);

const base = demoDashboardData.watchlist[0]!;
const row = (symbol: string, changes: Partial<WatchlistRow>): WatchlistRow => ({ ...base, symbol, ...changes });

const rows = [
  row('ABOVE', { targetBuyZone: 100, distanceToTarget: 1.8, levelUnchecked: false }),
  row('BELOW', { targetBuyZone: 100, distanceToTarget: -4, levelUnchecked: false }),
  row('AT', { targetBuyZone: 100, distanceToTarget: 0, levelUnchecked: false }),
  row('SCORE', { targetBuyZone: null, distanceToTarget: 337.9, levelUnchecked: false }),
  row('UNREAD', { targetBuyZone: 100, distanceToTarget: Number.NaN, levelUnchecked: false }),
  row('UNCHECKED', { targetBuyZone: 100, distanceToTarget: 1.8, levelUnchecked: true }),
  row('TINY', { targetBuyZone: 100, distanceToTarget: 0.02, levelUnchecked: false }),
];

describe('watchlist level gap (row 425)', () => {
  it('names the percent direction on desktop and phone without inventing a gap for score-only or unknown rules', () => {
    const { container } = render(<WatchTriggers rows={rows} signals={demoDashboardData.signals} soloMode={false} />);
    const desktop = [...container.querySelectorAll('td[data-level-gap]')].map((cell) => cell.textContent);
    expect(desktop).toEqual([
      '+1.8% above', '-4.0% below', '0.0% at level', 'Score-only rule',
      'Gap unavailable', 'Level not checked', '<0.1% above',
    ]);
    const phone = [...container.querySelectorAll('p[data-level-gap]')].map((line) => line.textContent);
    expect(phone).toEqual(desktop.map((value) => `Level gap: ${value}`));
    expect([...container.querySelectorAll('th[title]')].find((th) => th.textContent === 'Your level')?.getAttribute('title'))
      .toContain('The price or setup score');
    expect([...container.querySelectorAll('th')].find((th) => th.textContent === 'Gap, %')?.title)
      .toContain('Percent above (+) or below (-)');
  });
});

it('explains phone price and alert state separately and labels the setup change', () => {
  const { container } = render(<WatchTriggers rows={[
    row('MET', { targetBuyZone: 100, distanceToTarget: -4, levelUnchecked: false, triggerState: 'triggered', scanned: true, signalScore: 73, scoreDelta: 5, alertScanScore: 88 }),
    row('WAIT', { targetBuyZone: 100, distanceToTarget: -4, levelUnchecked: false, triggerState: 'not_ready' }),
    row('OVER', { targetBuyZone: 100, distanceToTarget: 9, levelUnchecked: false, triggerState: 'not_ready' }),
    row('SCORE', { targetBuyZone: null, levelUnchecked: false, triggerState: 'triggered' }),
    row('UNCHECKED', { targetBuyZone: 100, distanceToTarget: -4, levelUnchecked: true, triggerState: 'triggered' }),
  ]} signals={[]} soloMode={false} />);
  const phone = (symbol: string) => container.querySelector(`[data-watch-list] a[href="/tickers/${symbol}"]`)?.closest('li')?.textContent;
  expect(phone('MET')).toContain('Price is below your level · Alert rule met');
  expect(phone('MET')).toContain('Score change +5');
  expect(phone('MET')).toContain('Alert scan 88');
  expect(phone('MET')).toContain('Level gap: -4.0% below');
  expect(phone('WAIT')).toContain('Price is below your level · not ready');
  // On a line of its own the state starts like a sentence.
  expect(phone('OVER')).toContain('Not ready');
  expect(phone('OVER')).not.toContain('not ready');
  expect(phone('SCORE')).toContain('Alert rule met');
  expect(phone('SCORE')).not.toContain('Price is');
  expect(phone('UNCHECKED')).toContain('Level not checked');
  expect(phone('UNCHECKED')).not.toContain('Alert rule met');
});
