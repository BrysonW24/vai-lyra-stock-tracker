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
  it('says Strong is not clearly ahead while it leads by less than a point', () => {
    expect(tierComparisonNote([group('strong_setup', 2.23), group('watchlist_setup', 2.12)])).toBe(
      'So far the Strong tier is not clearly ahead of the Watchlist tier over 20 days (average +2.23% against +2.12%). Strong means a higher score, not a measured edge.',
    );
    expect(tierComparisonNote([group('strong_setup', 1.29), group('watchlist_setup', 0.3)])).toMatch(/not clearly ahead/);
    expect(tierComparisonNote([group('strong_setup', 0.3), group('watchlist_setup', 0.3)])).toMatch(/has not done better than/);
  });
  it('says nothing once Strong leads by a point, or when either is not measured', () => {
    expect(tierComparisonNote([group('strong_setup', 2.3), group('watchlist_setup', 1.3)])).toBeNull();
    expect(tierComparisonNote([group('strong_setup', 1.31), group('watchlist_setup', 0.3)])).toBeNull();
    expect(tierComparisonNote([group('strong_setup', null), group('watchlist_setup', 0.3)])).toBeNull();
    expect(tierComparisonNote([group('strong_setup', -1, 0), group('watchlist_setup', 0.3)])).toBeNull();
    expect(tierComparisonNote([group('watchlist_setup', 0.3)])).toBeNull();
  });
});
