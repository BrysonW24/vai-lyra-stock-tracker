/**
 * The results row under "What is new" (ticker-v3.html, frame 1f), for a made-up company. The quarters have the shape
 * `keptQuarters` returns: figures as first reported, a restatement listed beside them.
 */
import { describe, expect, it } from 'vitest';
import { olderResults, resultsItem, type KeptQuarters } from '@/components/tickers/results-item';
import { whereADotSits } from '@/components/tickers/where-a-dot-sits';
import type { IndexedFiling } from '@/lib/sec/filing-index';
import type { Quarter, QuarterFigure } from '@/lib/sec/quarters';

const NOW = new Date('2026-12-23T10:41:00Z');
const REPORT = '0000000001-26-000009';
const figure = (value: number, filed: string, over: Partial<QuarterFigure> = {}): QuarterFigure => ({ value, accession: REPORT, filed, form: '10-Q', ...over });
const quarter = (periodEnd: string, sales: QuarterFigure | null): Quarter => ({
  periodStart: periodEnd, periodEnd, fiscalYear: 2026, fiscalQuarter: 3, sales, grossProfit: null, operatingProfit: null, netIncome: null,
});
const EARLIER = figure(338_000_000, '2025-11-13', { accession: '0000000001-25-000008' });
const kept = (latest: QuarterFigure | null, earlier: QuarterFigure | null = EARLIER, over: Partial<KeptQuarters> = {}): KeptQuarters => ({
  cik: 1, newestEnd: '2026-09-30', quarters: [quarter('2025-09-30', earlier), quarter('2026-09-30', latest)], ...over,
});
const LATEST = figure(412_000_000, '2026-11-12');
const title = (latest: number, earlier: number) => resultsItem(kept(figure(latest, '2026-11-12'), figure(earlier, '2025-11-13')), [], NOW)?.title;

describe('the results row', () => {
  it('reads as drawn: sales against a year earlier, the day the quarter ended, the day the report was filed, and the sales', () => {
    expect(resultsItem(kept(LATEST), [], NOW)).toMatchObject({ kind: 'results', title: 'Sales up 22% on a year earlier', meta: 'Results to 30 Sep · filed 12 Nov', value: 'US$412m', day: '2026-11-12' });
  });

  it('says a fall as a fall, and no change to speak of as about the same', () => {
    expect(title(324_000_000, 338_000_000)).toBe('Sales down 4% on a year earlier');
    expect(title(338_900_000, 338_000_000)).toBe('Sales about the same as a year earlier');
    expect(title(337_100_000, 338_000_000)).toBe('Sales about the same as a year earlier');
    expect(title(41_000_000, 2_000_000)).toBe('Sales up 1,950% on a year earlier');
  });

  it('opens the report when the filing list names it, and its page on SEC\u2019s site when not', () => {
    const filing: IndexedFiling = { accession: REPORT, form: '10-Q', filed: '2026-11-12', period: '2026-09-30', acceptedAt: null, doc: 'nwr-q3.htm' };
    expect(resultsItem(kept(LATEST), [filing], NOW)!.href).toBe('https://www.sec.gov/Archives/edgar/data/1/000000000126000009/nwr-q3.htm');
    expect(resultsItem(kept(LATEST), [], NOW)!.href).toBe('https://www.sec.gov/Archives/edgar/data/1/000000000126000009/0000000001-26-000009-index.htm');
  });

  it('measures against the year-earlier figure the company last gave', () => {
    const restated = (value: number | null) => figure(338_000_000, '2025-11-13', { revisions: [{ value, accession: REPORT, filed: '2026-11-12', form: '10-Q' }] });
    expect(resultsItem(kept(LATEST, restated(300_000_000)), [], NOW)!.title).toBe('Sales up 37% on a year earlier');
    // Restated, and to what is not known: there is nothing fair to measure against.
    expect(resultsItem(kept(LATEST, restated(null)), [], NOW)).toBeNull();
  });

  it('has no row when a figure is missing, zero, or the newest quarter was restated', () => {
    expect(resultsItem(null, [], NOW)).toBeNull();
    expect(resultsItem(kept(null), [], NOW)).toBeNull();
    expect(resultsItem(kept(LATEST, null), [], NOW)).toBeNull();
    expect(resultsItem(kept(LATEST, figure(0, '2025-11-13')), [], NOW)).toBeNull();
    expect(resultsItem(kept(figure(412_000_000, '2026-11-12', { revisions: [{ value: 400_000_000, accession: '0000000001-26-000010', filed: '2026-12-01', form: '10-Q/A' }] })), [], NOW)).toBeNull();
  });

  it('has no row when a newer quarter was reported and its sales are not known', () => {
    expect(resultsItem(kept(LATEST, EARLIER, { newestEnd: '2026-12-31' }), [], NOW)).toBeNull();
  });

  it('leaves once the next report is well overdue: an old report is not new', () => {
    expect(resultsItem(kept(LATEST), [], new Date('2027-03-31T00:00:00Z'))).not.toBeNull();
    expect(resultsItem(kept(LATEST), [], new Date('2027-04-03T00:00:00Z'))).toBeNull();
  });

  it('has no dot: a filing day with no time is not placed by guess', () => {
    const item = resultsItem(kept(LATEST), [], NOW)!;
    expect(whereADotSits(item.dated!, { dates: ['2026-11-11', '2026-11-12', '2026-11-13'] }, 'NWR')).toEqual({ placed: false, why: 'no-time' });
  });
});

describe('the results of earlier quarters', () => {
  const from = (periodEnd: string, value: number, filed: string, n: number) => quarter(periodEnd, figure(value, filed, { accession: `0000000001-26-00000${n}` }));
  const quarters = [
    from('2024-12-31', 100_000_000, '2025-02-12', 1), from('2025-06-30', 200_000_000, '2025-08-12', 2), from('2025-09-30', 338_000_000, '2025-11-13', 3),
    from('2025-12-31', 150_000_000, '2026-02-12', 4), from('2026-06-30', 180_000_000, '2026-08-12', 5), from('2026-09-30', 412_000_000, '2026-11-12', 6),
  ];

  it('sets each beside its own year before, newest first, without the newest, and names a year that is not the filing\u2019s', () => {
    const rows = olderResults({ cik: 1, newestEnd: '2026-09-30', quarters }, []);
    expect(rows.map((row) => [row.title, row.meta, row.value])).toEqual([
      ['Sales down 10% on a year earlier', 'Results to 30 Jun · filed 12 Aug', 'US$180m'],
      ['Sales up 50% on a year earlier', 'Results to 31 Dec 2025 · filed 12 Feb', 'US$150m'],
    ]);
  });

  it('leaves out a quarter only seen beside a later one, and has none when nothing is kept', () => {
    const seenLater = quarters.map((one) => (one.periodEnd === '2025-12-31' ? { ...one, fiscalYear: null, fiscalQuarter: null } : one));
    expect(olderResults({ cik: 1, newestEnd: '2026-09-30', quarters: seenLater }, []).map((row) => row.day)).toEqual(['2026-08-12']);
    expect(olderResults(null, [])).toEqual([]);
  });
});
