import { describe, expect, it } from 'vitest';
import { tierComparisonNote, withCommas } from '@/components/track-record/TrackRecordView';

const stat = (avgReturnPct: number | null, n = 100) => ({ horizon: '20d' as const, n, winRatePct: 50, avgReturnPct, medianReturnPct: 0, bestPct: 5, worstPct: -5 });
const group = (signalStatus: string, avg: number | null, n = 100) => ({ signalStatus, horizons: [stat(avg, n)] });

describe('track record wording (row 433, V4-062)', () => {
  it('puts thousands separators on the headline count', () => {
    expect(withCommas(12688)).toBe('12,688');
    expect(withCommas(999)).toBe('999');
  });
  it('says plainly when Strong has not beaten Watchlist over 20 days', () => {
    const note = tierComparisonNote([group('strong_setup', -0.3), group('watchlist_setup', 0.3)]);
    expect(note).toMatch(/Strong tier has not done better than the Watchlist tier/);
    expect(note).toMatch(/not a measured edge/);
  });
  it('says nothing when Strong does beat Watchlist, or either is not measured', () => {
    expect(tierComparisonNote([group('strong_setup', 1.2), group('watchlist_setup', 0.3)])).toBeNull();
    expect(tierComparisonNote([group('strong_setup', null), group('watchlist_setup', 0.3)])).toBeNull();
    expect(tierComparisonNote([group('strong_setup', -1, 0), group('watchlist_setup', 0.3)])).toBeNull();
    expect(tierComparisonNote([group('watchlist_setup', 0.3)])).toBeNull();
  });
});
