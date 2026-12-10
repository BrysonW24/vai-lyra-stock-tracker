// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildDailyBrief } from '@/lib/daily-brief';
import { demoDashboardData } from '@/lib/demo-data';
import { demoMarketContext } from '@/lib/market-context';
import { boardSubtitle } from '@/components/HoldingsMomentumBoard';
import type { WatchlistRow } from '@/types/scanner';

/** Row 454 (V4-129, V4-130, V4-133): the Full home's brief and holdings board say only what is true. */
describe('the daily brief', () => {
  it('says sample market figures are sample figures in the same sentence', () => {
    const brief = buildDailyBrief(demoDashboardData, { ...demoMarketContext, source: 'sample' });
    const market = brief.lines.find((line) => line.label === 'Market');
    expect(market?.text).toMatch(/^Sample market figures, not today's/);
    expect(market?.text).not.toMatch(/backdrop/);
  });

  it('keeps the regime sentence for a live market read', () => {
    const brief = buildDailyBrief(demoDashboardData, { ...demoMarketContext, source: 'live', regime: 'neutral' });
    expect(brief.lines.find((line) => line.label === 'Market')?.text).toMatch(/^Neutral backdrop/);
  });

  const watched = (symbol: string, triggerState: WatchlistRow['triggerState'], distanceToTarget: number): WatchlistRow => ({
    ...demoDashboardData.watchlist[0],
    symbol,
    triggerState,
    distanceToTarget,
  });

  it('reads the watchlist from the same rule state as the watchlist page', () => {
    // NVDA reached the level the user set; the price distance alone said 11.5% away.
    const data = { ...demoDashboardData, watchlist: [watched('NVDA', 'triggered', -11.5), watched('AMD', 'approaching', 3)] };
    const line = buildDailyBrief(data, demoMarketContext).lines.find((l) => l.label === 'Watchlist');
    expect(line?.text).toBe('NVDA has reached the level you set.');
    expect(line?.text).not.toMatch(/11\.5|away|closest/);
  });

  it('names the closest name when none has reached its level', () => {
    const data = { ...demoDashboardData, watchlist: [watched('AMD', 'approaching', 3), watched('MU', 'not_ready', 9)] };
    const line = buildDailyBrief(data, demoMarketContext).lines.find((l) => l.label === 'Watchlist');
    expect(line?.text).toMatch(/^AMD is closest to the level you set - ~.* away\.$/);
  });
});

describe('the holdings momentum subtitle', () => {
  const scored = new Set(['MSFT', 'NVDA', 'AVGO', 'AMD']);

  it('names a holding Lyra does not score instead of promising it a panel', () => {
    const text = boardSubtitle(['BHP'], scored);
    expect(text).toBe('Showing the strongest setups on the radar. BHP is not scored by Lyra, so it has no panel here.');
    expect(text).not.toMatch(/Your 1 holding/);
  });

  it('counts only the holdings that have a panel', () => {
    expect(boardSubtitle(['NVDA', 'BHP', 'CBA'], scored)).toBe(
      'Your 1 holding + top radar setups · swap any panel to any ticker. BHP and CBA are not scored by Lyra, so they have no panel here.',
    );
    expect(boardSubtitle(['NVDA', 'AMD'], scored)).toBe('Your 2 holdings + top radar setups · swap any panel to any ticker');
  });
});
