// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TickerNotScanned } from '@/components/TickerNotScanned';
import { readDailyScores, withDailyScores, type DailyScore } from '@/lib/daily-scores';
import { buildSmallCapDetail, buildSmallCapsView } from '@/lib/small-caps-view';
import type { SignalRow } from '@/types/scanner';

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], error: null as null | { code: string }, none: false, asked: [] as unknown[][] }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => {
    if (db.none) return null;
    const query: Record<string, unknown> = {};
    for (const word of ['from', 'select', 'eq', 'gte', 'order']) query[word] = (...args: unknown[]) => (db.asked.push([word, ...args]), query);
    query.range = async (from: number, to: number) => ({ data: db.error ? null : db.rows.slice(from, to + 1), error: db.error });
    return query;
  },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/' }));

const stored = (symbol: string) => ({ symbol, company_name: `${symbol} Example`, score: '62.00', signal_status: 'watchlist_setup', session_day: '2026-12-24' });
const daily = (symbol: string, score = 62): DailyScore => ({ symbol, companyName: `${symbol} Example`, score, status: 'watchlist_setup', day: '2026-12-24' });
const scanned = (symbol: string, score: number) => ({ symbol, score, scoredDay: '2026-12-24' }) as SignalRow;

beforeEach(() => Object.assign(db, { rows: [], error: null, none: false, asked: [] }));

describe('reading the daily scores', () => {
  it('reads every page, and asks only for companies switched on and read in the last six days', async () => {
    db.rows = Array.from({ length: 1001 }, (_, n) => stored(`N${n}`));
    const rows = await readDailyScores(new Date('2026-12-28T00:00:00Z'));
    expect(rows).toHaveLength(1001);
    expect(rows![0]).toEqual({ ...daily('N0'), companyName: 'N0 Example' });
    expect(db.asked).toContainEqual(['eq', 'enabled', true]);
    expect(db.asked).toContainEqual(['gte', 'session_day', '2026-12-22']);
  });

  it('is empty before the table exists or with no database, and null when the read failed', async () => {
    db.error = { code: 'PGRST205' };
    expect(await readDailyScores()).toEqual([]);
    db.error = { code: 'PGRST301' };
    expect(await readDailyScores()).toBeNull();
    db.none = true;
    expect(await readDailyScores()).toEqual([]);
  });

  it('leaves a company the scan covers with the scan score alone', () => {
    const rows = withDailyScores([scanned('POWL', 80)], [daily('POWL', 20), daily('LUNR')]);
    expect(rows.map((row) => [row.symbol, row.score])).toEqual([['POWL', 80], ['LUNR', 62]]);
  });
});

describe('Small companies', () => {
  const momentum = (rows: ReturnType<typeof withDailyScores>) => buildSmallCapDetail('POWL', rows)!.parts.find((part) => part.name === 'Price momentum')!.reading;

  it('says a daily score is read once a day, and a scan score is from the scan', () => {
    expect(momentum(withDailyScores([], [daily('POWL')]))).toMatch(/, once-a-day read of .*24 Dec/);
    expect(momentum(withDailyScores([scanned('POWL', 62)], []))).toMatch(/, scan of .*24 Dec/);
    expect(buildSmallCapsView(withDailyScores([], [daily('POWL')])).scan).toMatch(/^the once-a-day read of hourly prices, .*24 Dec/);
  });

  it('names both reads when some companies are in the scan and some are not', () => {
    expect(buildSmallCapsView(withDailyScores([scanned('POWL', 62)], [daily('LUNR')])).scan).toBe('the latest scan and once-a-day read');
  });

  it('is unchanged while there are no daily scores', () => {
    expect(buildSmallCapDetail('POWL', withDailyScores([], []))).toEqual(buildSmallCapDetail('POWL', []));
    expect(buildSmallCapsView(withDailyScores([], null))).toEqual(buildSmallCapsView([]));
  });
});

describe('the page of a stock outside the scan', () => {
  const page = (row?: DailyScore) => renderToStaticMarkup(<TickerNotScanned symbol="POWL" examples={[]} priceRead={{ valid: false }} daily={row} />);

  it('shows the daily score and when it was read', () => {
    const html = page(daily('POWL', 61.6));
    expect(html).toContain('>62</p>');
    expect(html).toContain('Read once a day, last after the close on ');
    expect(html).toContain('Scores here use hourly prices.');
    expect(html).not.toContain('No market listing found');
  });

  it('never says there is no score beside one, whether or not the reader holds the company', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ valid: false })));
    const draw = async (row: DailyScore | 'unread' | undefined, held: boolean) => {
      const { container } = render(<TickerNotScanned symbol="POWL" examples={[]} priceRead={null} daily={row} accountLots={held ? [{ quantity: 10, averagePrice: 20 }] : []} />);
      await screen.findByTestId(held ? 'owned-not-scored' : 'not-scanned-price');
      const text = container.textContent;
      cleanup();
      return text;
    };
    for (const held of [true, false]) {
      expect(await draw(daily('POWL'), held)).not.toMatch(/does not score|no score/);
      const unread = await draw('unread', held);
      expect(unread).toContain('The score for POWL could not be read just now.');
      expect(unread).not.toMatch(/does not score|no score/);
      expect(await draw(undefined, held)).toContain('does not score POWL');
    }
  });

  it('says what it always said without one', () => {
    expect(page()).toContain('No market listing found for POWL');
  });
});
