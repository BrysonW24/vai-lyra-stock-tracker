// @vitest-environment jsdom
/**
 * Row 519, audit A5 (and row 522, the shared level bar on a page): each Simple watchlist row leads
 * with where the price sits against the reader's level, drawn by the shared LevelBar and carrying the
 * engine's own gap. A score-only rule, an unchecked level or a missing price keeps the words.
 */
import { cleanup, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { demoDashboardData } from '@/lib/demo-data';
import { formatNumber } from '@/lib/format';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(cleanup);

const sample = demoDashboardData.watchlist[0];
const card = (item: typeof sample) => {
  installMemoryStorage();
  const { container } = render(<WatchTriggers rows={[item]} signals={demoDashboardData.signals} soloMode={false} simple />);
  return container.querySelector('[data-watch-list] > li') as HTMLElement;
};

describe('the Simple watchlist row leads with the level bar (A5)', () => {
  it('draws the bar and says the engine gap before the setup score', () => {
    const row = card({ ...sample, symbol: 'MSFT', currentPrice: 103, targetBuyZone: 100, distanceToTarget: 3, levelUnchecked: false, priceFinal: true });
    const gap = row.querySelector('[data-level-gap]') as HTMLElement;
    expect(gap.textContent).toContain('3% above your $100 level');
    expect(gap.querySelector('[aria-label]')?.getAttribute('aria-label')).toContain('3.0 percent above your $100.00 level, as of last close');
    expect(row.textContent!.indexOf('above your')).toBeLessThan(row.textContent!.indexOf('Score '));
  });

  it('shows the engine figure, not a second sum of its own', () => {
    const row = card({ ...sample, symbol: 'MSFT', currentPrice: 103, targetBuyZone: 100, distanceToTarget: 2.5, levelUnchecked: false });
    expect(row.querySelector('[data-level-gap] [aria-label]')?.getAttribute('aria-label')).toContain('2.5 percent above');
  });

  it('keeps the words for a score-only rule or an unchecked level', () => {
    expect(card({ ...sample, targetBuyZone: null }).querySelector('[data-level-gap]')?.textContent).toBe('Level gap: Score-only rule');
    cleanup();
    expect(card({ ...sample, targetBuyZone: 100, levelUnchecked: true }).querySelector('[data-level-gap]')?.textContent).toBe('Level gap: Level not checked');
  });

  it('names MACD Histogram in full and keeps the score at a readable size', () => {
    const row = card({ ...sample, targetBuyZone: 100, distanceToTarget: 3, currentPrice: 103 });
    expect(row.textContent).toContain('MACD Histogram');
    expect(row.textContent).not.toMatch(/\| Hist /);
    // One reading a line, its name then its figure, never three run together with pipes.
    expect(row.textContent).not.toContain('|');
    expect(within(row).getByText('MACD Histogram').parentElement!.textContent).toBe(`MACD Histogram${formatNumber(sample.macdHistogram, 2)}`);
    expect(within(row).getByText('Volume vs normal').parentElement!.textContent).toBe(`Volume vs normal${formatNumber(sample.volumeRatio, 2)}x`);
    const score = [...row.querySelectorAll('span.sr-only')].find((n) => n.textContent === 'Score ')!.parentElement!;
    expect(score.className).toContain('text-sm');
    expect(score.className).not.toMatch(/text-\[\d+px\]/);
  });
});
