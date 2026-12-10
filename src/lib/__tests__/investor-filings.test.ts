import { describe, expect, it } from 'vitest';
import { mergeFilings, type FilingRow } from '@/lib/investor-filings';
import type { Investor } from '@/lib/world-radar';

const roster = (id: string): Investor => ({
  id,
  name: `Manager ${id}`,
  firm: `Firm ${id}`,
  strategy: 's',
  themes: [],
  filingType: '13F',
  filingDate: '2026-05-15',
  periodEnd: '2026-03-31',
  moves: [{ symbol: 'NVDA', name: 'Nvidia', action: 'hold', weightPct: 16.4 }],
});

const filing = (over: Partial<FilingRow> = {}): FilingRow => ({
  manager_id: 'a',
  period_end: '2026-09-30',
  filing_date: '2026-11-16',
  form: '13F-HR',
  positions: [
    { cusip: '1', symbol: 'NVDA', name: 'Nvidia', weight_pct: 0.004, action: 'hold' },
    { cusip: '2', symbol: null, name: 'Iren Limited', weight_pct: 4.051, action: 'reduce' },
  ],
  options: [{ cusip: '1', symbol: 'NVDA', name: 'Nvidia', kind: 'put', pct_of_shares_book: 11.5 }],
  ...over,
});

describe('investor filings', () => {
  it('replaces a hand-typed book with the filing: real dates, share weight, options kept apart', () => {
    const [inv] = mergeFilings([roster('a')], [filing()]);
    expect(inv.source).toBe('sec');
    expect(inv.filingDate).toBe('2026-11-16');
    expect(inv.periodEnd).toBe('2026-09-30');
    const nvda = inv.moves[0];
    expect(nvda.weightPct).toBe(0.004); // the shares are 0.004%, not the 11.5% the puts represent
    expect(nvda.note).toMatch(/put options on it worth 11\.5% of the shares book.*not counted in the weight/);
    expect(inv.options?.[0]).toMatchObject({ kind: 'put', pctOfSharesBook: 11.5 });
  });

  it('shows a name with no ticker by name only, and an unknown change as listed', () => {
    const [inv] = mergeFilings([roster('a')], [filing({ positions: [{ cusip: '2', symbol: null, name: 'Iren Limited', weight_pct: 4, action: 'unknown' }] })]);
    expect(inv.moves[0]).toMatchObject({ symbol: '', name: 'Iren Limited', action: 'listed' });
  });

  it('uses the newest quarter, and keeps the hand-typed list, marked, for a manager with no filing', () => {
    const merged = mergeFilings([roster('a'), roster('b')], [filing({ period_end: '2026-06-30', filing_date: '2026-08-14' }), filing()]);
    expect(merged[0].periodEnd).toBe('2026-09-30');
    expect(merged[1].source).toBe('hand-typed');
    expect(merged[1].moves[0].weightPct).toBe(16.4);
  });
});

describe('filing address and skipped quarter', () => {
  it('links a filing to its own sec.gov page by cik and accession', () => {
    const [inv] = mergeFilings([roster('a')], [filing({ cik: '0002045724', accession: '0001234567-26-000123' })]);
    expect(inv.filingUrl).toBe('https://www.sec.gov/Archives/edgar/data/2045724/000123456726000123/');
  });
  it('has no link when the accession is missing or not an accession', () => {
    expect(mergeFilings([roster('a')], [filing({ cik: '1', accession: null })])[0].filingUrl).toBeUndefined();
    expect(mergeFilings([roster('a')], [filing({ cik: '1', accession: '../x' })])[0].filingUrl).toBeUndefined();
  });
  it('says so when the filing it compares with is more than a quarter back', () => {
    const rows = [filing({ period_end: '2026-09-30' }), filing({ period_end: '2026-03-31' })];
    expect(mergeFilings([roster('a')], rows)[0].comparedWithPeriod).toBe('2026-03-31');
    const adjacent = [filing({ period_end: '2026-09-30' }), filing({ period_end: '2026-06-30' })];
    expect(mergeFilings([roster('a')], adjacent)[0].comparedWithPeriod).toBeUndefined();
  });
});
