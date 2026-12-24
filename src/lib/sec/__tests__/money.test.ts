import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => void store.set(key, structuredClone(value)),
}));

import { salesYears } from '../history';
import { nineMonthReports, profitAShare, quarterMoney } from '../money';
import type { CompanyFacts } from '../parse';
import { newestPeriodEnd, quarterlyFigures } from '../quarters';
import { readCompanyMoney } from '../read';

/** A made-up company with a calendar year, in the shape SEC's company facts answer with. No reply here was fetched from SEC. */
type Fact = { start: string; end: string; val: number; filed: string; form: string; accn: string; fy: number; fp: string };
const fact = (start: string, end: string, val: number, filed: string, accn: string, fp = 'Q3'): Fact =>
  ({ start, end, val, filed, accn, fp, form: fp === 'FY' ? '10-K' : '10-Q', fy: Number(end.slice(0, 4)) });
const company = (tags: Record<string, Fact[]>): CompanyFacts & { cik: number } => ({
  cik: 11,
  facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([tag, rows]) => [tag, { units: { [tag.startsWith('EarningsPerShare') ? 'USD/shares' : 'USD']: rows } }])) },
});

const LAST_YEAR = ['2025-07-01', '2025-09-30'] as const;
const THIS_YEAR = ['2026-07-01', '2026-09-30'] as const;
const NOW = Date.parse('2026-12-25T00:00:00Z');
const EPS = 'EarningsPerShareDiluted';

/** The third quarter against the one a year earlier, both given by this year's report, with last year's own report before it. */
const pair = (now: number, before: number, firstSaid = before): Fact[] => [
  fact(...LAST_YEAR, firstSaid, '2025-11-01', 'A-25-3'),
  fact(...LAST_YEAR, before, '2026-11-01', 'A-26-3'),
  fact(...THIS_YEAR, now, '2026-11-01', 'A-26-3'),
];
const year = (y: number, val: number, filed = `${y + 1}-02-10`): Fact => fact(`${y}-01-01`, `${y}-12-31`, val, filed, `A-${filed.slice(2, 4)}-0`, 'FY');
const moneyOf = (facts: CompanyFacts, now = NOW) => quarterMoney(quarterlyFigures(facts), newestPeriodEnd(facts), now, nineMonthReports(facts, quarterlyFigures(facts)));

beforeEach(() => store.clear());

describe('profit a share against a year earlier', () => {
  it('compares inside one filing, so a share split is not read as a fall', () => {
    // Ten new shares for each old one between the two reports: last year first said 6.70, and 0.67 since.
    expect(profitAShare(company({ NetIncomeLoss: pair(80, 67), [EPS]: pair(0.8, 0.67, 6.7) }))).toEqual({
      span: 'quarter', now: 0.8, before: 0.67, periodEnd: '2026-09-30', beforeEnd: '2025-09-30', filing: { form: '10-Q', filed: '2026-11-01', accession: 'A-26-3' },
    });
  });

  it('is not known when no one filing gives both quarters', () => {
    const rows = pair(0.8, 0.67, 6.7).filter((row) => !(row.accn === 'A-26-3' && row.end === LAST_YEAR[1]));
    expect(profitAShare(company({ NetIncomeLoss: pair(80, 67), [EPS]: rows }))).toBeNull();
  });

  it('is not known when an amended report changes the quarter and leaves last year out', () => {
    const amended = fact(...THIS_YEAR, 0.7, '2026-12-01', 'A-26-4');
    expect(profitAShare(company({ NetIncomeLoss: pair(80, 67), [EPS]: [...pair(0.8, 0.67), amended] }))).toBeNull();
    // The same figure given again changes nothing.
    expect(profitAShare(company({ NetIncomeLoss: pair(80, 67), [EPS]: [...pair(0.8, 0.67), { ...amended, val: 0.8 }] }))).toMatchObject({ now: 0.8, before: 0.67 });
  });

  it('is not known when the filing gives two figures for the quarter', () => {
    expect(profitAShare(company({ NetIncomeLoss: pair(80, 67), [EPS]: [...pair(0.8, 0.67), fact(...THIS_YEAR, 0.9, '2026-11-01', 'A-26-3')] }))).toBeNull();
  });

  it('reads a loss filed under the one tag for basic and diluted', () => {
    expect(profitAShare(company({ NetIncomeLoss: pair(-12, -19), EarningsPerShareBasicAndDiluted: pair(-0.12, -0.19) }))).toMatchObject({ now: -0.12, before: -0.19 });
  });

  it('gives the full year against the one before when the last quarter is not filed on its own', () => {
    const facts = company({
      NetIncomeLoss: [year(2024, 90), year(2025, 120), fact('2025-01-01', '2025-09-30', 80, '2025-11-01', 'A-25-3')],
      [EPS]: [fact(...LAST_YEAR, 0.3, '2025-11-01', 'A-25-3'), year(2024, 0.9, '2026-02-10'), year(2025, 1.2)],
    });
    expect(profitAShare(facts)).toMatchObject({ span: 'year', now: 1.2, before: 0.9, periodEnd: '2025-12-31', beforeEnd: '2024-12-31' });
  });

  it('never puts an older quarter in the place of the newest', () => {
    expect(profitAShare(company({ NetIncomeLoss: [...pair(80, 67), fact('2026-10-01', '2026-12-31', 90, '2027-02-01', 'A-27-0', 'Q4')], [EPS]: pair(0.8, 0.67) }))).toBeNull();
  });
});

describe('the newest quarter against a year earlier', () => {
  it('puts both sides on the newest report\'s footing, and names each filing it read', () => {
    // A division was sold: last year's quarter first said 508 and this year's report gives it again as 461.
    const got = moneyOf(company({ Revenues: pair(600, 461, 508), NetIncomeLoss: pair(-12, -19) }))!;
    expect(got).toEqual({
      periodEnd: '2026-09-30', beforeEnd: '2025-09-30', sales: { now: 600, before: 461 }, profit: { now: -12, before: -19 }, nineMonths: [],
      filings: [{ form: '10-Q', filed: '2026-11-01', accession: 'A-26-3' }, { form: '10-Q', filed: '2025-11-01', accession: 'A-25-3' }],
    });
  });

  it('leaves a side that is not known out, never as zero', () => {
    const got = moneyOf(company({ Revenues: [fact(...THIS_YEAR, 600, '2026-11-01', 'A-26-3')], NetIncomeLoss: pair(80, 67) }))!;
    expect(got.sales).toBeNull();
    expect(got.profit).toEqual({ now: 80, before: 67 });
  });

  it('names the nine-month reports a last quarter was worked out from', () => {
    const nine = (y: number, val: number) => fact(`${y}-01-01`, `${y}-09-30`, val, `${y}-11-01`, `N-${y}`);
    const got = moneyOf(company({ Revenues: [nine(2024, 300), year(2024, 420), nine(2025, 330), year(2025, 470)] }), Date.parse('2026-03-01'))!;
    expect(got.sales).toEqual({ now: 140, before: 120 });
    expect(got.nineMonths).toEqual([{ form: '10-Q', filed: '2025-11-01', accession: 'N-2025' }, { form: '10-Q', filed: '2024-11-01', accession: 'N-2024' }]);
  });

  it('is not shown once it is old enough for the next one to be due', () => {
    const facts = company({ Revenues: pair(600, 461) });
    expect(moneyOf(facts, Date.parse('2027-05-01'))).not.toBeNull();
    expect(moneyOf(facts, Date.parse('2027-06-01'))).toBeNull();
  });
});

describe('sales by year', () => {
  it('gives each year with the filing it was read from, and a year not known with neither', () => {
    const contracts = 'RevenueFromContractWithCustomerExcludingAssessedTax';
    const got = salesYears(company({ Revenues: [year(2025, 300)], [contracts]: [year(2024, 100), year(2025, 110)] }));
    expect(got).toEqual([
      { periodEnd: '2024-12-31', sales: null, filing: null },
      { periodEnd: '2025-12-31', sales: 300, filing: { form: '10-K', filed: '2026-02-10', accession: 'A-26-0' } },
    ]);
  });

  it('is empty for a company with no US-dollar yearly figures', () => {
    expect(salesYears(company({}))).toEqual([]);
  });
});

describe('the read for one company\'s page', () => {
  const facts = company({ Revenues: [...pair(600, 461), year(2024, 1500), year(2025, 1900)], NetIncomeLoss: [...pair(80, 67), year(2025, 300)], [EPS]: pair(0.8, 0.67) });
  const sec = (answer: () => Response = () => Response.json(facts)) =>
    vi.fn(async (url: string | URL | Request, _init?: RequestInit) => (String(url).endsWith('company_tickers.json') ? Response.json({ 0: { cik_str: 11, ticker: 'KSTL' } }) : answer()));

  it('gives the quarter, profit a share, the years and the yearly accounts, then answers from the kept copy', async () => {
    const fetchImpl = sec();
    const got = await readCompanyMoney('KSTL', { nowMs: NOW, fetchImpl });
    expect(got).toMatchObject({
      state: 'ok', cik: 11, figures: { periodEnd: '2025-12-31', revenue: 1900 },
      money: { quarter: { sales: { now: 600, before: 461 } }, perShare: { now: 0.8, before: 0.67 }, years: [{ sales: 1500 }, { sales: 1900 }] },
    });
    const asked = fetchImpl.mock.calls.length;
    expect(await readCompanyMoney('KSTL', { nowMs: NOW + 3_600_000, fetchImpl })).toEqual(got);
    expect(fetchImpl.mock.calls).toHaveLength(asked);
  });

  it('reads again, once, a copy kept from before sales by year were read', async () => {
    await readCompanyMoney('KSTL', { nowMs: NOW, fetchImpl: sec() });
    const key = [...store.keys()].find((name) => name.startsWith('sec:quarters'))!;
    const { years: _years, perShare: _perShare, ...old } = store.get(key) as Record<string, unknown>;
    store.set(key, old);
    // The SEC does not answer: the yearly accounts still stand, and the rest is not read, which is not none.
    const down = sec(() => new Response('', { status: 503 }));
    expect(await readCompanyMoney('KSTL', { nowMs: NOW + 1, fetchImpl: down })).toMatchObject({ state: 'ok', figures: { revenue: 1900 }, money: null });
    const up = sec();
    expect(await readCompanyMoney('KSTL', { nowMs: NOW + 2, fetchImpl: up })).toMatchObject({ money: { years: [{ sales: 1500 }, { sales: 1900 }] } });
    const asked = up.mock.calls.length;
    await readCompanyMoney('KSTL', { nowMs: NOW + 3, fetchImpl: up });
    expect(up.mock.calls).toHaveLength(asked);
  });

  it('says why there is nothing, and never asks the SEC about a stock listed elsewhere', async () => {
    const fetchImpl = sec(() => new Response('', { status: 404 }));
    expect(await readCompanyMoney('KSTL.AX', { nowMs: NOW, fetchImpl })).toEqual({ state: 'elsewhere', symbol: 'KSTL.AX' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await readCompanyMoney('KSTL', { nowMs: NOW, fetchImpl })).toEqual({ state: 'none', symbol: 'KSTL' });
    store.clear();
    expect(await readCompanyMoney('KSTL', { nowMs: NOW, fetchImpl: sec(() => new Response('', { status: 503 })) })).toEqual({ state: 'failed', symbol: 'KSTL' });
  });
});
