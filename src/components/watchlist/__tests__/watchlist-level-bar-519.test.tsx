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
    const row = card({ ...sample, symbol: 'MSFT', currentPrice: 103, targetBuyZone: 100, distanceToTarget: 3, levelUnchecked: false, priceFinal: true, priceBarDay: '2026-12-09' });
    const gap = row.querySelector('[data-level-gap]') as HTMLElement;
    expect(gap.textContent).toContain('3% above your US$100 level');
    expect(gap.querySelector('[aria-label]')?.getAttribute('aria-label')).toContain('3.0 percent above your US$100.00 level, as of Wed 9 Dec close');
    expect(row.textContent!.indexOf('above your')).toBeLessThan(row.textContent!.indexOf('Score '));
  });

  it("calls a price a close only when it is one, and gives a price read mid-session its own time", () => {
    vi.useFakeTimers({ now: new Date('2026-12-09T20:50:00Z'), toFake: ['Date'] });
    try {
      // An account row's price is its alert scan's bar: 3:42pm in New York, with the session still open.
      const row = card({ ...sample, symbol: 'MSFT', currentPrice: 103, targetBuyZone: 100, distanceToTarget: 3, levelUnchecked: false, priceAsOf: '2026-12-09T20:42:00Z', priceFinal: undefined, priceBarDay: undefined });
      expect(row.querySelector('[data-level-gap] [aria-label]')?.getAttribute('aria-label')).toContain('as of 15:42 New York');
    } finally {
      vi.useRealTimers();
    }
  });

  it("dates the move by its own session, not by the price's", () => {
    vi.useFakeTimers({ now: new Date('2026-12-11T02:00:00Z'), toFake: ['Date'] });
    try {
      const row = card({ ...sample, symbol: 'MSFT', dayChangePct: -1.2, priceAsOf: '2026-12-09T20:42:00Z', priceFinal: undefined, priceBarDay: undefined, moveDay: { priceDay: '2026-12-10', priceFinal: true } });
      expect(row.textContent).toContain('on Thursday');
      expect(row.textContent).not.toContain('on Wednesday');
    } finally {
      vi.useRealTimers();
    }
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
