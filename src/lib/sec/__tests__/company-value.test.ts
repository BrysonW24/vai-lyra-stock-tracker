/** Profit and company value from SEC company facts, in the shape data.sec.gov returns. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ cache: new Map<string, unknown>(), splits: [] as { date: string; factor: number; label: string }[] | null }));
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.cache.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => void store.cache.set(key, structuredClone(value)),
}));
vi.mock('@/lib/market/corporate-actions', () => ({ readActions: async () => (store.splits ? { currency: 'USD', dividends: [], splits: store.splits, readAt: '' } : null) }));

import { coverageLine, figuresAt, keptCompanyValues, readingFrom, refreshCompanyValues, yearsProfit } from '@/lib/sec/company-value';
import type { CompanyFacts } from '@/lib/sec/parse';

const NOW = Date.UTC(2026, 11, 24, 12);
const HOUR = 3_600_000;

type Fact = { start?: string; end: string; val: number; accn: string; form: string; filed: string; fy?: number; fp?: string };
const REPORTS = [
  { start: '2025-10-01', end: '2025-12-31', accn: 'K25', form: '10-K', filed: '2026-02-10', fp: 'Q4' },
  { start: '2026-01-01', end: '2026-03-31', accn: 'Q1', form: '10-Q', filed: '2026-05-05', fp: 'Q1' },
  { start: '2026-04-01', end: '2026-06-30', accn: 'Q2', form: '10-Q', filed: '2026-08-04', fp: 'Q2' },
  { start: '2026-07-01', end: '2026-09-30', accn: 'Q3', form: '10-Q', filed: '2026-11-03', fp: 'Q3' },
];

/** A company with 100 shares whose four quarters made `profits`. */
function company({ profits = [100, 100, 100, 100], cover = [{ val: 98 }], average = 100, perShare = profits[3]! / 100, form = '10-Q' }: { profits?: number[]; cover?: { val: number; end?: string }[]; average?: number; perShare?: number; form?: string } = {}) {
  const [autumn, ...since] = profits as [number, number, number, number];
  const yearToDate = since.reduce((total, value) => total + value, 0);
  const profit: Fact[] = [
    ...REPORTS.map((report, index) => ({ ...report, val: profits[index]!, fy: index ? 2026 : 2025 })),
    // The yearly report, and the nine months in the newest one beside the same nine months a year earlier.
    { ...REPORTS[0]!, start: '2025-01-01', val: 300 + autumn, fy: 2025, fp: 'FY' },
    { ...REPORTS[3]!, start: '2026-01-01', val: yearToDate, fy: 2026 },
    { ...REPORTS[3]!, start: '2025-01-01', end: '2025-09-30', val: 300, fy: 2026 },
  ];
  const last = { ...REPORTS[3]!, form, fy: 2026 };
  return {
    cik: 1,
    facts: {
      'us-gaap': {
        NetIncomeLoss: { units: { USD: profit } },
        WeightedAverageNumberOfDilutedSharesOutstanding: { units: { shares: [{ ...last, val: average }] } },
        EarningsPerShareDiluted: { units: { 'USD/shares': [{ ...last, val: perShare }] } },
      },
      dei: { EntityCommonStockSharesOutstanding: { units: { shares: cover.map(({ val, end = '2026-10-30' }) => ({ end, val, accn: 'Q3', form, filed: '2026-11-03', fy: 2026, fp: 'Q3' })) } } },
    },
  };
}
const at = (facts: unknown, price = 20, splits: { date: string; factor: number; label: string }[] = []) => figuresAt(price, readingFrom(facts as CompanyFacts, splits, price, NOW), NOW);

beforeEach(() => {
  store.cache.clear();
  store.splits = [];
});

describe('the figures', () => {
  it('divides the price by a year of profit a share, and says which year', () => {
    expect(at(company()).pricePerDollarOfProfit).toEqual({ value: 5, from: '2025-10-01', to: '2026-09-30', readAt: '2026-12-24T12:00:00.000Z' });
  });

  it('gives a very large figure as it is', () => {
    expect(at(company({ profits: [1, -2, 1, 0.5], perShare: 0.005 }), 200).pricePerDollarOfProfit.value).toBe(40_000);
  });

  it('says no profit for a loss, with the year it covers', () => {
    expect(at(company({ profits: [100, -300, 50, 60] })).pricePerDollarOfProfit).toMatchObject({ value: null, reason: 'loss', from: '2025-10-01', to: '2026-09-30' });
  });

  it('values the company on the cover page count, and never on the average alone', () => {
    expect(at(company()).companyValue).toMatchObject({ value: 1_960, shares: { count: 98, date: '2026-10-30' } });
    expect(at(company({ cover: [] })).companyValue).toMatchObject({ value: null, reason: 'shares_not_known' });
    // Two classes on one cover.
    expect(at(company({ cover: [{ val: 90 }, { val: 8 }] })).companyValue).toMatchObject({ value: null, reason: 'shares_not_known' });
  });

  it.each([[105, 2_100], [95, 1_900], [106, null], [94, null], [160, null]])('with %i shares on the cover beside an average of 100, the value is %s', (val, value) => {
    const figures = at(company({ cover: [{ val }] }));
    expect(figures.companyValue).toMatchObject(value === null ? { value, reason: 'share_counts_differ' } : { value });
    // The cover count never touches the profit figure.
    expect(figures.pricePerDollarOfProfit.value).toBe(5);
  });

  it('never takes one share class for the company', () => {
    // 40 shares at $1 are not the 100 earned.
    const oneClass = at(company({ average: 40, perShare: 1, cover: [{ val: 40 }] }));
    expect(oneClass.companyValue).toMatchObject({ value: null, reason: 'shares_not_known' });
    expect(oneClass.pricePerDollarOfProfit).toMatchObject({ value: null, reason: 'shares_not_known' });
  });

  it('puts a split since the report on both share counts, and one before it on neither', () => {
    const after = at(company(), 5, [{ date: '2026-12-01', factor: 4, label: '4-for-1' }]);
    expect([after.pricePerDollarOfProfit.value, after.companyValue.value]).toEqual([5, 1_960]);
    const before = at(company(), 20, [{ date: '2026-07-02', factor: 4, label: '4-for-1' }]);
    expect([before.pricePerDollarOfProfit.value, before.companyValue.value]).toEqual([5, 1_960]);
  });

  it('gives nothing when the price has moved so far that a split may have come since the filings were read', () => {
    const reading = readingFrom(company() as CompanyFacts, [], 20, NOW);
    expect(figuresAt(5, reading, NOW)).toMatchObject({ pricePerDollarOfProfit: { reason: 'price_changed' }, companyValue: { reason: 'price_changed' } });
    expect(figuresAt(22, reading, NOW).pricePerDollarOfProfit.value).toBeCloseTo(5.5);
  });
});

describe('the year of profit', () => {
  const profitOf = (facts: unknown) => yearsProfit(facts as CompanyFacts, NOW).profit;

  it('uses the newest figure a quarter was given', () => {
    const facts = company();
    facts.facts['us-gaap'].NetIncomeLoss.units.USD.push({ ...REPORTS[1]!, val: 80, accn: 'Q1A', form: '10-Q/A', filed: '2026-06-01', fy: 2026 });
    facts.facts['us-gaap'].NetIncomeLoss.units.USD.find((row) => row.start === '2026-01-01' && row.end === '2026-09-30')!.val = 280;
    expect(profitOf(facts).value).toBe(380);
  });

  it('gives none when the quarters and the yearly report are more than 2% apart, for any name', () => {
    const withYear = (val: number) => {
      const facts = company();
      facts.facts['us-gaap'].NetIncomeLoss.units.USD.find((row) => row.start === '2025-01-01' && row.end === '2025-12-31')!.val = val;
      return yearsProfit(facts as CompanyFacts, NOW);
    };
    expect(withYear(407).profit.value).toBe(400);
    expect(withYear(420)).toEqual({ profit: { value: null, reason: 'does_not_add_up' }, check: { quarters: 400, yearly: 420 } });
  });

  it('gives none when there is no yearly report to check against', () => {
    const facts = company();
    facts.facts['us-gaap'].NetIncomeLoss.units.USD = facts.facts['us-gaap'].NetIncomeLoss.units.USD.filter((row) => row.end !== '2025-12-31' || row.start !== '2025-01-01');
    expect(profitOf(facts)).toEqual({ value: null, reason: 'does_not_add_up' });
  });

  it('says earlier results were restated when only part of a worked-out quarter was given again', () => {
    const facts = company();
    const profit = facts.facts['us-gaap'].NetIncomeLoss.units.USD;
    // The last quarter of 2025 comes only from the year less nine months, and the nine months are later given again.
    profit.splice(0, 1);
    profit.push({ ...REPORTS[2]!, start: '2025-01-01', end: '2025-09-30', val: 300, accn: 'OLD', filed: '2025-11-04', fy: 2025, fp: 'Q3' });
    expect(profitOf(facts).value).toBe(400);
    profit.find((row) => row.accn === 'Q3' && row.end === '2025-09-30')!.val = 280;
    expect(profitOf(facts)).toEqual({ value: null, reason: 'restated' });
  });

  it('gives none when a quarter is missing from the middle or the end', () => {
    for (const missing of [1, 3]) {
      const facts = company();
      facts.facts['us-gaap'].NetIncomeLoss.units.USD.splice(missing, 1);
      expect(profitOf(facts)).toEqual({ value: null, reason: 'quarter_missing' });
    }
  });

  it('says so for a foreign filer and for a company with no recent report', () => {
    const foreign = company({ form: '20-F' });
    foreign.facts['us-gaap'].NetIncomeLoss.units.USD.forEach((row) => (row.form = '20-F'));
    expect(at(foreign)).toMatchObject({ pricePerDollarOfProfit: { reason: 'foreign_accounts' }, companyValue: { value: null, reason: 'foreign_accounts' } });
    expect(yearsProfit(company() as CompanyFacts, NOW + 200 * 24 * HOUR).profit).toEqual({ value: null, reason: 'old_report' });
  });
});

describe('reading SEC', () => {
  const asked: string[] = [];
  let answer: (url: string) => Response;
  const fetchImpl = (async (input: RequestInfo | URL) => {
    asked.push(String(input));
    return String(input).endsWith('company_tickers.json')
      ? Response.json({ 0: { cik_str: 1, ticker: 'AAA', title: 'A' }, 1: { cik_str: 2, ticker: 'BBB', title: 'B' }, 2: { cik_str: 3, ticker: 'CCC', title: 'C' }, 3: { cik_str: 4, ticker: 'BRK-B', title: 'D' } })
      : answer(String(input));
  }) as typeof fetch;
  const names = [{ symbol: 'AAA', price: 20 }, { symbol: 'BBB', price: 20 }, { symbol: 'CCC', price: 20 }];
  const refresh = (nowMs = NOW, most?: number) => refreshCompanyValues(names, { nowMs, fetchImpl, spacingMs: 0, most });
  const good = (url: string) => Response.json({ ...company(), cik: Number(url.match(/CIK0*(\d+)/)![1]) });
  const companies = () => asked.filter((url) => url.includes('companyfacts')).length;

  beforeEach(() => {
    asked.length = 0;
    answer = good;
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  it('reads each name once a day, a few at a time, longest waiting first', async () => {
    expect(await refresh(NOW, 2)).toEqual({ read: 2, left: 1 });
    expect(await refresh(NOW + HOUR, 2)).toEqual({ read: 1, left: 0 });
    expect(await refresh(NOW + 2 * HOUR)).toEqual({ read: 0, left: 0 });
    expect(companies()).toBe(3);
    expect(Object.values(await keptCompanyValues(['AAA', 'BBB', 'CCC'])).map((reading) => reading?.profit.value)).toEqual([400, 400, 400]);
    expect((await refresh(NOW + 24 * HOUR, 2)).read).toBe(2);
  });

  it('keeps the last good figure under its own date when a later read fails, and tries again after an hour', async () => {
    await refresh();
    answer = () => new Response('', { status: 500 });
    await refresh(NOW + 25 * HOUR);
    expect((await keptCompanyValues(['AAA'])).AAA).toMatchObject({ readAt: '2026-12-24T12:00:00.000Z', profit: { value: 400 } });
    asked.length = 0;
    await refresh(NOW + 25.5 * HOUR);
    expect(companies()).toBe(0);
    answer = good;
    await refresh(NOW + 26 * HOUR);
    expect((await keptCompanyValues(['AAA'])).AAA!.readAt).toBe('2026-12-25T14:00:00.000Z');
  });

  it('stops at a refusal and leaves SEC alone until the hour is up', async () => {
    answer = () => new Response('', { status: 403 });
    expect((await refresh()).read).toBe(0);
    expect(companies()).toBe(1);
    await refresh(NOW + 60_000);
    expect(companies()).toBe(1);
  });

  it('does not keep a count when the splits could not be read', async () => {
    store.splits = null;
    await refresh();
    expect((await keptCompanyValues(['AAA'])).AAA).toBeUndefined();
  });

  it('says a name is not with SEC, and never keeps another company\'s file as its own', async () => {
    answer = () => Response.json({ ...company(), cik: 99 });
    await refreshCompanyValues([{ symbol: 'BHP.AX', price: 40 }, { symbol: 'AAA', price: 20 }], { nowMs: NOW, fetchImpl, spacingMs: 0 });
    const kept = await keptCompanyValues(['BHP.AX', 'AAA']);
    expect(figuresAt(40, kept['BHP.AX'], NOW).companyValue).toMatchObject({ value: null, reason: 'not_with_sec' });
    expect(figuresAt(20, kept.AAA, NOW).pricePerDollarOfProfit).toMatchObject({ value: null, reason: 'unclear_company' });
  });

  it('gives neither figure for one listed class, whose report may count in the other', async () => {
    await refreshCompanyValues([{ symbol: 'BRK.B', price: 500 }], { nowMs: NOW, fetchImpl, spacingMs: 0 });
    const kept = await keptCompanyValues(['BRK.B']);
    expect(figuresAt(500, kept['BRK.B'], NOW)).toMatchObject({ pricePerDollarOfProfit: { reason: 'share_classes' }, companyValue: { reason: 'share_classes' } });
    expect(companies()).toBe(0);
  });

  it('prints the coverage and every name that does not check', () => {
    const read = (facts: unknown) => readingFrom(facts as CompanyFacts, [], 20, NOW);
    const off = company({ cover: [{ val: 160 }] });
    off.facts['us-gaap'].NetIncomeLoss.units.USD.find((row) => row.start === '2025-01-01' && row.end === '2025-12-31')!.val = 500;
    expect(coverageLine([read(company()), read(off), read(company({ cover: [] })), undefined], ['AAA', 'BBB', 'CCC', 'DDD'], NOW)).toBe(
      'SEC company values: 3 of 4 names read; price for $1 of profit 2, no profit 0; company value 1; profit added both ways 3, ' +
        'disagree 1 (BBB 0.0m by quarters, 0.0m by year); cover count 2, none 1 (CCC); cover and average more than 5% apart 1 (BBB cover 0.0m 2026-10-30, average 0.0m 2026-09-30)',
    );
  });
});
