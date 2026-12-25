import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TickerDetail } from '@/components/TickerDetail';
import { ScoreFiguresPanel } from '@/components/tickers/ScoreDetail';
import { demoDashboardData } from '@/lib/demo-data';

// A closed session goes by its weekday for a week and by its date after that, so these days are read soon after.
beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-06-03T02:00:00Z'), toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

const base = demoDashboardData.signals[0];
const intel = { news: [], newsSource: 'sample' as const, pageMode: 'supabase' as const };
/** The stock page and, one tap down on More about, the figures behind the score: every place the move is written. */
const drawn = (signal: typeof base) =>
  renderToStaticMarkup(
    <>
      <TickerDetail signal={signal} intel={intel} />
      <ScoreFiguresPanel signal={signal} mode="supabase" />
    </>,
  );

describe('ticker move matches its read cadence', () => {
  it('shows only a daily move for a daily recompute', () => {
    const html = drawn({ ...base, scoredOn: 'daily', priceChange1h: Number.NaN, priceChange1d: -4 });
    expect(html).not.toContain('1H / 1D');
    expect(html).toContain('1D');
    // The word after the move is the session's day once it has closed (move-day-words.test.ts).
    expect(html).toContain('(-4.0%) on Tuesday');
    expect(html).not.toContain('NaN');
  });

  it('does not show a stale hourly value when this score was recomputed daily', () => {
    const html = drawn({ ...base, scoredOn: 'daily', priceChange1h: 1.2, priceChange1d: -4 });
    expect(html).not.toContain('1H / 1D');
    expect(html).not.toContain('+1.2% /');
    expect(html).toContain('-4.0%');
  });

  it('does not promise an hourly move when the hourly value is absent', () => {
    const html = drawn({ ...base, scoredOn: 'hourly', priceChange1h: Number.NaN, priceChange1d: -4 });
    expect(html).not.toContain('1H / 1D');
    expect(html).not.toContain('NaN');
    expect(html).toContain('-4.0%');
  });

  it('keeps the hourly figure for a stored hourly scan', () => {
    const html = drawn({ ...base, scoredOn: undefined, priceChange1h: 1.2, priceChange1d: -4 });
    expect(html).toContain('1H / 1D');
    expect(html).toContain('+1.2% / -4.0%');
  });
});
