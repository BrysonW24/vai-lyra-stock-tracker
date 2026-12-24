/** Today's price on the rows the nightly job keeps. The database answers as Production's REST interface does, through the real client. */
import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ cache: new Map<string, unknown>(), rows: [] as unknown[], asked: [] as URL[], status: 200 }));
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.cache.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => void store.cache.set(key, value),
}));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () =>
    createClient('https://example.supabase.co', 'anon', {
      auth: { persistSession: false },
      global: {
        fetch: async (input: RequestInfo | URL) => {
          store.asked.push(new URL(String(input)));
          return Response.json(store.status === 200 ? store.rows : { code: 'PGRST205', message: 'Could not find the table' }, { status: store.status });
        },
      },
    }),
}));

import { figuresAt, readCompanyValues, type CompanyValueRow } from '@/lib/sec/company-value';

const NOW = Date.UTC(2026, 11, 24, 12);
const DAY = 86_400_000;
const readAt = '2026-12-23T22:30:00+00:00';
/** A company with 98 shares on its cover page, 100 on average, and $400 of profit, read when a share was $20. */
const row = (more: Partial<CompanyValueRow> = {}): CompanyValueRow => ({
  symbol: 'AAA', read_at: readAt, price_at_read: 20, profit_usd: 400, profit_from: '2025-10-01', profit_to: '2026-09-30', no_profit_reason: null,
  diluted_shares: 100, cover_shares: 98, cover_on: '2026-10-30', no_value_reason: null, ...more,
});

beforeEach(() => {
  store.cache.clear();
  store.asked = [];
  store.status = 200;
  store.rows = [row()];
});

describe('the figures at today\'s price', () => {
  it('gives the price for each $1 of profit and the company\'s value, each with its dates', () => {
    expect(figuresAt(20, row(), NOW)).toEqual({
      pricePerDollarOfProfit: { value: 5, from: '2025-10-01', to: '2026-09-30', readAt },
      companyValue: { value: 1_960, shares: { count: 98, date: '2026-10-30' }, readAt },
    });
    expect(figuresAt(22, row({ profit_usd: '400', diluted_shares: '100.0', cover_shares: '98', price_at_read: '20.00' }), NOW)).toMatchObject({
      pricePerDollarOfProfit: { value: 5.5 }, companyValue: { value: 2_156 },
    });
  });

  it('gives a very large figure as it is', () => {
    expect(figuresAt(20, row({ profit_usd: 0.05 }), NOW).pricePerDollarOfProfit.value).toBe(40_000);
  });

  it.each([-90, 0])('says no profit for a year of %i, with the year, and still values the company', (profit_usd) => {
    expect(figuresAt(20, row({ profit_usd }), NOW)).toMatchObject({ pricePerDollarOfProfit: { value: null, reason: 'loss', from: '2025-10-01', to: '2026-09-30' }, companyValue: { value: 1_960 } });
  });

  it('gives the job\'s own reason for a figure it could not stand behind, and keeps the other', () => {
    const restated = row({ profit_usd: null, profit_from: null, profit_to: null, no_profit_reason: 'restated' });
    expect(figuresAt(20, restated, NOW)).toMatchObject({ pricePerDollarOfProfit: { value: null, reason: 'restated', readAt }, companyValue: { value: 1_960 } });
    expect(figuresAt(20, row({ cover_shares: 160, no_value_reason: 'share_counts_differ' }), NOW)).toMatchObject({ pricePerDollarOfProfit: { value: 5 }, companyValue: { value: null, reason: 'share_counts_differ' } });
    const noCount = row({ diluted_shares: null, cover_shares: null, cover_on: null, no_value_reason: 'shares_not_known' });
    expect(figuresAt(20, noCount, NOW)).toMatchObject({ pricePerDollarOfProfit: { value: null, reason: 'shares_not_known' }, companyValue: { value: null, reason: 'shares_not_known' } });
  });

  it('gives nothing when the price has moved so far that a split may have come since the read', () => {
    for (const price of [5, 80]) expect(figuresAt(price, row(), NOW)).toMatchObject({ pricePerDollarOfProfit: { value: null, reason: 'price_changed' }, companyValue: { value: null, reason: 'price_changed' } });
  });

  it('stops giving a figure from reports that have grown old because no later read got through', () => {
    expect(figuresAt(20, row(), NOW + 150 * DAY)).toMatchObject({ pricePerDollarOfProfit: { value: null, reason: 'old_report' }, companyValue: { value: null, reason: 'shares_not_known' } });
  });

  it('says not read yet for a name with no row', () => {
    expect(figuresAt(20, undefined, NOW)).toMatchObject({ pricePerDollarOfProfit: { value: null, reason: 'not_read_yet' }, companyValue: { value: null, reason: 'not_read_yet' } });
  });
});

describe('reading what the job keeps', () => {
  it('gives the rows that have been read, by symbol, and keeps them for the next reader', async () => {
    expect((await readCompanyValues()).AAA).toEqual(row());
    expect(store.asked[0]!.pathname).toBe('/rest/v1/company_values');
    expect(store.asked[0]!.searchParams.get('read_at')).toBe('not.is.null');
    await readCompanyValues();
    expect(store.asked).toHaveLength(1);
  });

  it('gives nothing while the table is missing or empty, and looks again next time', async () => {
    store.status = 404;
    expect(await readCompanyValues()).toEqual({});
    store.status = 200;
    store.rows = [];
    expect(await readCompanyValues()).toEqual({});
    store.rows = [row()];
    expect(Object.keys(await readCompanyValues())).toEqual(['AAA']);
  });
});
