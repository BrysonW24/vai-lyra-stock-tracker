import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ScoreFiguresPanel } from '@/components/tickers/ScoreDetail';
import { demoDashboardData } from '@/lib/demo-data';
import { isStoredRead, STORED_BARS_LINE } from '@/lib/bar-basis';

/**
 * Board row 534: the worker scans hourly bars, so a stored row's "200MA" is 200 hourly bars, about
 * 31 trading days. The figures behind the score (More about, one tap from the ticker page) keep main's
 * labels and add one line saying which bars, only on a row that is the last hourly scan.
 */
const base = demoDashboardData.signals[0];
const page = (signal: typeof base) => renderToStaticMarkup(<ScoreFiguresPanel signal={signal} mode="supabase" />);

describe('which bars a row\'s averages count (row 534)', () => {
  it('a stored hourly row says its averages count hourly bars, about 31 trading days for the 200', () => {
    const html = page({ ...base, scoredOn: undefined, sample: undefined });
    expect(html).toContain(STORED_BARS_LINE);
    expect(STORED_BARS_LINE).toContain('hourly bars, not days');
    expect(STORED_BARS_LINE).toContain('about 31 trading days');
    expect(html).toContain('200MA');
    expect(html).toContain('Where RSI comes from');
    expect(html).toContain('Where the MACD histogram comes from');
  });

  it('a row recomputed on daily bars, or a sample row, carries no such line', () => {
    expect(page({ ...base, scoredOn: 'daily' })).not.toContain(STORED_BARS_LINE);
    expect(page({ ...base, scoredOn: undefined, sample: true })).not.toContain(STORED_BARS_LINE);
  });

  it('decides stored from the bars the row was scored on', () => {
    expect(isStoredRead({ scoredOn: undefined })).toBe(true);
    expect(isStoredRead({ scoredOn: 'hourly' })).toBe(true);
    expect(isStoredRead({ scoredOn: 'daily' })).toBe(false);
    expect(isStoredRead({ scoredOn: undefined, sample: true })).toBe(false);
  });
});
