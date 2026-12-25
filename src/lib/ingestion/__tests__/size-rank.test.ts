import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompanyValueRow } from '@/lib/sec/company-value';
import { FACT_DAYS, type FactsDb } from '../company-facts';
import { rankBySize, readSizeRank, type IndustryRow } from '../size-rank';

const stored = vi.hoisted(() => ({ values: vi.fn() }));
vi.mock('@/lib/sec/company-value', async (load) => ({ ...(await load<typeof import('@/lib/sec/company-value')>()), readCompanyValues: stored.values }));

const NOW = new Date('2026-12-24T08:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

const industry = (symbol: string, cik: number, more: Partial<IndustryRow> = {}, sic = '3569'): IndustryRow => ({ symbol, value: { cik, sic, industry: 'Industrial Machinery' }, read_at: daysAgo(2), ...more });
/** Every made-up share is US$10, so 960 million shares are worth US$9.6bn. */
const filed = (symbol: string, millionShares: number | null, reason: string | null = null): CompanyValueRow => ({
  symbol, read_at: daysAgo(1), price_at_read: '10', profit_usd: null, profit_from: null, profit_to: null, no_profit_reason: 'quarter_missing',
  diluted_shares: null, cover_shares: millionShares === null ? null : String(millionShares * 1e6), cover_on: millionShares === null ? null : '2026-10-30', no_value_reason: reason,
});
const priced = (symbol: string, more: object = {}) => ({ symbol, close: 10, ...more });

const SHARES: Record<string, number> = { NWR: 960, AAA: 2000, BBB: 50, CCC: 40, DDD: 30, EEE: 20 };
const NAMES = Object.keys(SHARES);
const signals = NAMES.map((name) => priced(name));
const industries = NAMES.map((name, at) => industry(name, 7 + at));
const values = Object.fromEntries(NAMES.map((name) => [name, filed(name, SHARES[name]!)]));

describe('a place by size', () => {
  it('is among the scanned companies SEC puts in the same industry, from reported shares and the price', () => {
    expect(rankBySize('NWR', signals, industries, values, NOW)).toEqual({
      rank: { place: 2, of: 6, withoutSize: 0, industry: 'Industrial Machinery', usd: 9.6e9, sharesOn: '2026-10-30' },
    });
  });

  it('leaves another industry, an ASX company and a sample out of the count', () => {
    const more = [...signals, priced('FAR'), priced('BIG.AX'), priced('TRY', { sample: true })];
    expect(rankBySize('NWR', more, [...industries, industry('FAR', 90, {}, '7372')], { ...values, FAR: filed('FAR', 9000) }, NOW)).toMatchObject({ rank: { place: 2, of: 6 } });
  });

  it('counts two share classes as one company', () => {
    const twice = rankBySize('NWR', [...signals, priced('AAB')], [...industries, industry('AAB', 8)], { ...values, AAB: filed('AAB', 2050) }, NOW);
    expect(twice).toMatchObject({ rank: { place: 2, of: 6, withoutSize: 0 } });
  });

  it('counts a company whose size is not known, and never ranks past it in silence', () => {
    const more = rankBySize('NWR', [...signals, priced('FOR')], [...industries, industry('FOR', 90)], { ...values, FOR: filed('FOR', null, 'foreign_accounts') }, NOW);
    expect(more).toMatchObject({ rank: { place: 2, of: 6, withoutSize: 1 } });
  });

  it('gives the reason when this company has no size', () => {
    const more = [...signals, priced('FFF')];
    const facts = [...industries, industry('FFF', 90)];
    expect(rankBySize('NWR', more, facts, { ...values, FFF: filed('FFF', 5), NWR: filed('NWR', null, 'share_counts_differ') }, NOW)).toEqual({ noSize: 'share_counts_differ' });
  });

  it('waits until every scanned US company has its industry, since one not read yet could be larger', () => {
    expect(rankBySize('NWR', [...signals, priced('NEW')], industries, values, NOW)).toBeNull();
    const old = industries.map((row) => (row.symbol === 'EEE' ? { ...row, read_at: daysAgo(FACT_DAYS + 1) } : row));
    expect(rankBySize('NWR', signals, old, values, NOW)).toBeNull();
  });

  it('is left out with fewer than five others, or for a company that is not scanned or has no industry', () => {
    expect(rankBySize('NWR', signals.slice(0, 5), industries, values, NOW)).toBeNull();
    expect(rankBySize('NWR', signals.slice(1), industries, values, NOW)).toBeNull();
    expect(rankBySize('NWR', signals, [{ ...industries[0]!, value: { cik: 7 } }, ...industries.slice(1)], values, NOW)).toBeNull();
  });
});

describe('the read', () => {
  const database = (answer: { data: unknown; error: unknown }) => {
    const asked: string[] = [];
    const query = { select: () => query, eq: (column: string, value: string) => (asked.push(`${column}=${value}`), query), limit: () => query, then: (done: (result: unknown) => unknown) => Promise.resolve(answer).then(done) };
    return { asked, db: { from: (table: string) => (asked.push(table), query) } as unknown as FactsDb };
  };
  beforeEach(() => void stored.values.mockReset().mockResolvedValue(values));

  it('reads one small table, and never the size list that comes from another source', async () => {
    const { db, asked } = database({ data: industries, error: null });
    expect(await readSizeRank(db, 'NWR', signals, NOW)).toMatchObject({ rank: { place: 2, of: 6 } });
    expect(asked).toEqual(['company_facts', 'fact=sits']);
  });

  it('says a read that failed is unread, never a company with nothing to compare', async () => {
    expect(await readSizeRank(database({ data: null, error: { message: 'down' } }).db, 'NWR', signals, NOW)).toBe('unread');
    expect(await readSizeRank(null, 'NWR', signals, NOW)).toBe('unread');
    // How the read of the sizes answers when it fails: no rows, and no error.
    stored.values.mockResolvedValue({});
    expect(await readSizeRank(database({ data: industries, error: null }).db, 'NWR', signals, NOW)).toBe('unread');
  });

  it('gives no place while no company has been read', async () => {
    expect(await readSizeRank(database({ data: [], error: null }).db, 'NWR', signals, NOW)).toBeNull();
  });
});
