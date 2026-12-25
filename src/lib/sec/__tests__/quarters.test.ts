import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => void store.set(key, structuredClone(value)),
}));

import { SCANNED_NAMES } from '../names';
import type { CompanyFacts } from '../parse';
import { againstYearEarlier, newestPeriodEnd, quarterlyFigures } from '../quarters';
import { keptQuarters, readSecCompany, readSecFundamentals, refreshQuarters } from '../read';

/**
 * A made-up company with a calendar year, in the shape SEC's company facts answer with.
 * No reply here was fetched from SEC.
 */
type Fact = { start: string; end: string; val: number; filed: string; form: string; accn: string; fy: number; fp: string };
const fact = (start: string, end: string, val: number, filed: string, accn: string, fp: string, form = fp === 'FY' ? '10-K' : '10-Q'): Fact =>
  ({ start, end, val, filed, form, accn, fy: Number(filed.slice(0, 4)) - (fp === 'FY' ? 1 : 0), fp });
const company = (tags: Record<string, Fact[]>, cik = 11): CompanyFacts & { cik: number } => ({
  cik,
  facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([tag, rows]) => [tag, { units: { USD: rows } }])) },
});

/** Two years of sales: each report gives its quarter, the same quarter a year before, and the year so far. */
const SALES: Fact[] = [
  fact('2025-01-01', '2025-03-31', 100, '2025-05-01', 'A-25-1', 'Q1'),
  fact('2025-04-01', '2025-06-30', 110, '2025-08-01', 'A-25-2', 'Q2'),
  fact('2025-01-01', '2025-06-30', 210, '2025-08-01', 'A-25-2', 'Q2'),
  fact('2025-07-01', '2025-09-30', 120, '2025-11-01', 'A-25-3', 'Q3'),
  fact('2025-01-01', '2025-09-30', 330, '2025-11-01', 'A-25-3', 'Q3'),
  fact('2025-01-01', '2025-12-31', 470, '2026-02-10', 'A-26-0', 'FY'),
  fact('2026-01-01', '2026-03-31', 150, '2026-05-01', 'A-26-1', 'Q1'),
  // The same report repeats last year's first quarter, unchanged.
  fact('2025-01-01', '2025-03-31', 100, '2026-05-01', 'A-26-1', 'Q1'),
  fact('2026-04-01', '2026-06-30', 160, '2026-08-01', 'A-26-2', 'Q2'),
  // ...and this one restates last year's second quarter.
  fact('2025-04-01', '2025-06-30', 104, '2026-08-01', 'A-26-2', 'Q2'),
];

beforeEach(() => store.clear());

describe('quarterly figures', () => {
  it('gives each quarter the figure first reported for it, tied to that filing, with the company\'s own fiscal quarter', () => {
    const quarters = quarterlyFigures(company({ Revenues: SALES }));
    expect(quarters.map((q) => `${q.fiscalYear} Q${q.fiscalQuarter} ${q.periodEnd} ${q.sales?.value}`)).toEqual([
      '2025 Q1 2025-03-31 100', '2025 Q2 2025-06-30 110', '2025 Q3 2025-09-30 120', '2025 Q4 2025-12-31 140', '2026 Q1 2026-03-31 150', '2026 Q2 2026-06-30 160',
    ]);
    expect(quarters[0]!.sales).toEqual({ value: 100, accession: 'A-25-1', filed: '2025-05-01', form: '10-Q' });
    expect(quarters[0]).toMatchObject({ grossProfit: null, operatingProfit: null, netIncome: null });
  });

  it('keeps the first figure when a later report restates the quarter, and lists the later one beside it', () => {
    const second = quarterlyFigures(company({ Revenues: SALES }))[1]!;
    expect(second.sales).toMatchObject({ value: 110, accession: 'A-25-2', revisions: [{ value: 104, accession: 'A-26-2', filed: '2026-08-01', form: '10-Q' }] });
    // A comparative repeated unchanged is not a revision.
    expect(quarterlyFigures(company({ Revenues: SALES }))[0]!.sales).not.toHaveProperty('revisions');
  });

  it('works a fourth quarter out as the year less the first nine months, and names both filings', () => {
    const fourth = quarterlyFigures(company({ Revenues: SALES }))[3]!;
    expect(fourth).toMatchObject({ periodStart: '2025-10-01', periodEnd: '2025-12-31' });
    expect(fourth.sales).toEqual({ value: 140, accession: 'A-26-0', filed: '2026-02-10', form: '10-K', derivedFrom: { yearAccession: 'A-26-0', nineMonthsAccession: 'A-25-3' } });
  });

  it('gives no fourth quarter when the nine months are under another tag or from another fiscal start', () => {
    const year = SALES.filter((row) => row.fp === 'FY');
    const rest = SALES.filter((row) => row.fp !== 'FY');
    const otherTag = quarterlyFigures(company({ Revenues: rest, SalesRevenueNet: year }));
    expect(otherTag.map((q) => q.periodEnd)).not.toContain('2025-12-31');
    const otherStart = quarterlyFigures(company({ Revenues: [...rest.filter((row) => row.end !== '2025-09-30' || row.start !== '2025-01-01'), fact('2025-01-05', '2025-09-30', 330, '2025-11-01', 'A-25-3', 'Q3'), ...year] }));
    expect(otherStart.map((q) => q.periodEnd)).not.toContain('2025-12-31');
  });

  it('gives no fourth quarter when the nine months were restated before the year was filed, and keeps it when they were restated after', () => {
    const before = quarterlyFigures(company({ Revenues: [...SALES, fact('2025-01-01', '2025-09-30', 310, '2025-12-15', 'A-25-4', 'Q3', '10-Q/A')] }));
    expect(before.map((q) => q.periodEnd)).not.toContain('2025-12-31');
    const after = quarterlyFigures(company({ Revenues: [...SALES, fact('2025-01-01', '2025-09-30', 310, '2026-11-01', 'A-26-3', 'Q3')] }));
    expect(after.find((q) => q.periodEnd === '2025-12-31')!.sales!.value).toBe(140);
  });

  it('lists a fourth quarter as restated when a later filing restates its parts, and gives the new figure only when both are on one footing', () => {
    const fourth = (...later: Fact[]) => quarterlyFigures(company({ Revenues: [...SALES, ...later] })).find((q) => q.periodEnd === '2025-12-31')!.sales!;
    const months = fact('2025-01-01', '2025-09-30', 300, '2026-11-01', 'A-26-3', 'Q3');
    const year = fact('2025-01-01', '2025-12-31', 425, '2027-02-10', 'A-27-0', 'FY');
    // AppLovin's shape: a business sold, so the next year's reports give both parts without it.
    expect(fourth(months, year)).toMatchObject({
      value: 140, accession: 'A-26-0',
      revisions: [{ value: 125, accession: 'A-27-0', filed: '2027-02-10', form: '10-K', derivedFrom: { yearAccession: 'A-27-0', nineMonthsAccession: 'A-26-3' } }],
    });
    // The year is given again unchanged after the nine months moved: the quarter took up the difference.
    expect(fourth(months, { ...year, val: 470 }).revisions).toMatchObject([{ value: 170 }]);
    // Only one part restated so far: restated, and to what is not known.
    expect(fourth(months).revisions).toEqual([{ value: null, accession: 'A-26-3', filed: '2026-11-01', form: '10-Q' }]);
    expect(fourth(year).revisions).toEqual([{ value: null, accession: 'A-27-0', filed: '2027-02-10', form: '10-K' }]);
    // The year restated a second time, after the nine months: two footings again, until the nine months are given once more.
    const again = fact('2025-01-01', '2025-12-31', 415, '2027-03-15', 'A-27-1', 'FY', '10-K/A');
    expect(fourth(months, year, again).revisions).toEqual([{ value: null, accession: 'A-27-1', filed: '2027-03-15', form: '10-K/A' }]);
    expect(fourth(months, year, again, { ...months, filed: '2027-11-01', accn: 'A-27-3' }).revisions).toMatchObject([{ value: 115, derivedFrom: { yearAccession: 'A-27-1', nineMonthsAccession: 'A-27-3' } }]);
    // Both parts given again, unchanged: nothing was restated.
    expect(fourth({ ...months, val: 330 }, { ...year, val: 470 })).not.toHaveProperty('revisions');
  });

  it('takes the total when a part of sales is filed under another tag, whichever tag that is', () => {
    const part = SALES.map((row) => ({ ...row, val: Math.round(row.val / 3) }));
    const contract = 'RevenueFromContractWithCustomerExcludingAssessedTax';
    const whole = quarterlyFigures(company({ Revenues: SALES })).map((q) => q.sales);
    // Affirm's total is under Revenues, NetApp's under contract sales.
    expect(quarterlyFigures(company({ [contract]: part, Revenues: SALES })).map((q) => q.sales)).toEqual(whole);
    expect(quarterlyFigures(company({ [contract]: SALES, Revenues: part })).map((q) => q.sales)).toEqual(whole);
  });

  describe('when the tag that holds the total gives no figure for a quarter', () => {
    const contract = 'RevenueFromContractWithCustomerExcludingAssessedTax';
    const third = (rows: Fact[]) => rows.map((row) => ({ ...row, val: Math.round(row.val / 3) }));
    const income = fact('2025-04-01', '2025-06-30', 9, '2025-08-01', 'A-25-2', 'Q2');
    const at = (quarters: ReturnType<typeof quarterlyFigures>, end: string) => quarters.find((q) => q.periodEnd === end);

    it('says sales are not known when two filings of one day disagree on the total', () => {
      const total = [fact('2025-04-01', '2025-06-30', 300, '2025-08-01', 'A-25-2', 'Q2'), fact('2025-04-01', '2025-06-30', 290, '2025-08-01', 'A-25-9', 'Q2', '10-Q/A')];
      const part = fact('2025-04-01', '2025-06-30', 100, '2025-08-01', 'A-25-2', 'Q2');
      expect(at(quarterlyFigures(company({ [contract]: [part], Revenues: total, NetIncomeLoss: [income] })), '2025-06-30')).toMatchObject({ sales: null, netIncome: { value: 9 } });
      // With no net income either there is nothing to show, so no quarter.
      expect(quarterlyFigures(company({ [contract]: [part], Revenues: total }))).toEqual([]);
    });

    it('says a fourth quarter is not known when only the part can be worked out', () => {
      const restated = fact('2025-01-01', '2025-09-30', 310, '2025-12-15', 'A-25-4', 'Q3', '10-Q/A');
      const quarters = quarterlyFigures(company({ [contract]: third(SALES), Revenues: [...SALES, restated] }));
      expect(at(quarters, '2025-12-31')).toBeUndefined();
      expect(at(quarters, '2025-09-30')!.sales!.value).toBe(120);
    });

    it('says sales are not known when a report left the total out, and other reports show the rest is a part', () => {
      const without = SALES.filter((row) => row.accn !== 'A-25-2' && !(row.end === '2025-06-30'));
      const quarters = quarterlyFigures(company({ [contract]: third(SALES), Revenues: without, NetIncomeLoss: [income] }));
      expect(at(quarters, '2025-06-30')!.sales).toBeNull();
      expect(at(quarters, '2025-03-31')!.sales!.value).toBe(100);
    });

    it('still says so over a year after the total stopped, but not for one wrong figure that long ago', () => {
      const part = [
        fact('2024-01-01', '2024-03-31', 100, '2024-05-01', 'A-24-1', 'Q1'),
        fact('2024-04-01', '2024-06-30', 100, '2024-08-01', 'A-24-2', 'Q2'),
        fact('2025-07-01', '2025-09-30', 120, '2025-11-01', 'A-25-3', 'Q3'),
      ];
      const total = part.slice(0, 2).map((row) => ({ ...row, val: 300 }));
      const last = (rows: Fact[]) => at(quarterlyFigures(company({ [contract]: part, Revenues: rows, NetIncomeLoss: [fact('2025-07-01', '2025-09-30', 9, '2025-11-01', 'A-25-3', 'Q3')] })), '2025-09-30')!.sales;
      expect(last(total)).toBeNull();
      // Zscaler's shape: one figure under Revenues, in one report, and never again.
      expect(last(total.slice(0, 1))).toMatchObject({ value: 120 });
      // A later filing that gives both tags the same figure settles it: they are both the total.
      const settled = fact('2024-04-01', '2024-06-30', 100, '2024-08-20', 'A-24-9', 'Q2', '10-Q/A');
      part.push(settled);
      expect(last([...total, settled])).toMatchObject({ value: 120 });
      // One odd figure after that is again only one: the two from before it no longer count.
      const odd = fact('2024-01-01', '2024-06-30', 200, '2024-08-25', 'A-24-10', 'Q2', '10-Q/A');
      part.push(odd);
      expect(last([...total, settled, { ...odd, val: 600 }])).toMatchObject({ value: 120 });
    });

    it('still reads a company that moved its total from one tag to another', () => {
      const old = SALES.filter((row) => row.filed < '2026-03-01');
      const now = SALES.filter((row) => row.filed >= '2025-11-01');
      expect(quarterlyFigures(company({ Revenues: old, [contract]: now })).map((q) => q.sales?.value)).toEqual([100, 110, 120, 140, 150, 160]);
    });
  });

  it('lets the tag change between quarters, and reads each measure from its own tags', () => {
    const quarters = quarterlyFigures(company({
      SalesRevenueNet: [fact('2025-01-01', '2025-03-31', 100, '2025-05-01', 'A-25-1', 'Q1')],
      Revenues: [fact('2025-04-01', '2025-06-30', 110, '2025-08-01', 'A-25-2', 'Q2')],
      OperatingIncomeLoss: [fact('2025-04-01', '2025-06-30', 22, '2025-08-01', 'A-25-2', 'Q2')],
      NetIncomeLoss: [fact('2025-04-01', '2025-06-30', -5, '2025-08-01', 'A-25-2', 'Q2')],
    }));
    expect(quarters.map((q) => q.sales?.value)).toEqual([100, 110]);
    expect(quarters[1]).toMatchObject({ operatingProfit: { value: 22 }, netIncome: { value: -5 }, grossProfit: null });
  });

  it('shows no figure when it is not known which came first', () => {
    const q1 = (rows: Fact[]) => quarterlyFigures(company({ Revenues: [...rows, fact('2025-04-01', '2025-06-30', 110, '2025-08-01', 'A-25-2', 'Q2')] }));
    // Two filings on one day disagree.
    const sameDay = [fact('2025-01-01', '2025-03-31', 100, '2025-05-01', 'A-25-1', 'Q1'), fact('2025-01-01', '2025-03-31', 90, '2025-05-01', 'A-25-9', 'Q1', '10-Q/A')];
    expect(q1(sameDay).map((q) => q.periodEnd)).toEqual(['2025-06-30']);
    // SEC's acceptance times settle it: the original came first, the amendment is a revision.
    const settled = quarterlyFigures(company({ Revenues: sameDay }), { 'A-25-1': '2025-05-01T08:00:00.000Z', 'A-25-9': '2025-05-01T17:00:00.000Z' });
    expect(settled[0]!.sales).toMatchObject({ value: 100, accession: 'A-25-1', revisions: [{ value: 90, accession: 'A-25-9', form: '10-Q/A' }] });
    // One filing gives the quarter two figures; an amendment is the first that carries it.
    expect(q1([fact('2025-01-01', '2025-03-31', 100, '2025-05-01', 'A-25-1', 'Q1'), fact('2025-01-01', '2025-03-31', 101, '2025-05-01', 'A-25-1', 'Q1')]).map((q) => q.periodEnd)).toEqual(['2025-06-30']);
    expect(q1([fact('2025-01-01', '2025-03-31', 100, '2025-05-01', 'A-25-1', 'Q1', '10-Q/A')]).map((q) => q.periodEnd)).toEqual(['2025-06-30']);
  });

  it('gives no fiscal quarter to one first seen as a comparative in a later report', () => {
    const [quarter] = quarterlyFigures(company({ Revenues: [fact('2024-01-01', '2024-03-31', 80, '2025-05-01', 'A-25-1', 'Q1')] }));
    expect(quarter).toMatchObject({ periodEnd: '2024-03-31', fiscalYear: null, fiscalQuarter: null, sales: { value: 80, accession: 'A-25-1' } });
  });

  it('keeps the last eight quarters, and reads nothing from other currencies, other standards or other forms', () => {
    const many = Array.from({ length: 11 }, (_, i) => {
      const start = new Date(Date.UTC(2023, i * 3, 1));
      const end = new Date(Date.UTC(2023, i * 3 + 3, 0));
      const filed = new Date(Date.UTC(2023, i * 3 + 4, 1));
      return fact(start.toISOString().slice(0, 10), end.toISOString().slice(0, 10), 100 + i, filed.toISOString().slice(0, 10), `B-${i}`, 'Q1');
    });
    const quarters = quarterlyFigures(company({ Revenues: many }));
    expect(quarters).toHaveLength(8);
    expect(quarters.at(-1)!.sales!.value).toBe(110);

    const eightK = fact('2025-01-01', '2025-03-31', 100, '2025-05-01', 'A-25-1', 'Q1', '8-K');
    expect(quarterlyFigures(company({ Revenues: [eightK] }))).toEqual([]);
    expect(quarterlyFigures({ facts: { 'us-gaap': { Revenues: { units: { EUR: [fact('2025-01-01', '2025-03-31', 100, '2025-05-01', 'A-25-1', 'Q1')] } } } } })).toEqual([]);
    expect(quarterlyFigures({ facts: { 'ifrs-full': { Revenue: { units: { USD: [fact('2025-01-01', '2025-03-31', 100, '2025-05-01', 'A-25-1', 'Q1')] } } } } })).toEqual([]);
    expect(quarterlyFigures({})).toEqual([]);
  });
});

describe('the last quarter against a year earlier', () => {
  const pairOf = (facts: CompanyFacts) => againstYearEarlier(quarterlyFigures(facts), newestPeriodEnd(facts));

  it('pairs the newest quarter with the same quarter a year before', () => {
    const pair = pairOf(company({ Revenues: SALES }))!;
    expect([pair.latest.periodEnd, pair.yearEarlier.periodEnd]).toEqual(['2026-06-30', '2025-06-30']);
    // The year-earlier figure is the one first reported, with its restatement beside it.
    expect(pair.yearEarlier.sales).toMatchObject({ value: 110, revisions: [{ value: 104 }] });
  });

  it('pairs nothing when the year-earlier quarter is missing', () => {
    expect(pairOf(company({ Revenues: SALES.filter((row) => row.end !== '2025-06-30') }))).toBeNull();
    expect(pairOf({})).toBeNull();
  });

  it('pairs nothing when the newest quarter is not known, rather than the one before it', () => {
    // One filing gives the second quarter of 2026 two figures.
    const twice = company({ Revenues: [...SALES, fact('2026-04-01', '2026-06-30', 161, '2026-08-01', 'A-26-2', 'Q2')] });
    expect(quarterlyFigures(twice).at(-1)!.periodEnd).toBe('2026-03-31');
    expect(pairOf(twice)).toBeNull();
    // The year is filed and its fourth quarter cannot be worked out: the third quarter is not the newest.
    const noFourth = company({ Revenues: [...SALES.filter((row) => row.filed < '2026-03-01' && !(row.start === '2025-01-01' && row.end === '2025-09-30')), fact('2024-07-01', '2024-09-30', 90, '2025-11-01', 'A-25-3', 'Q3')] });
    expect(quarterlyFigures(noFourth).at(-1)!.periodEnd).toBe('2025-09-30');
    expect(pairOf(noFourth)).toBeNull();
  });
});

describe('keeping the quarters', () => {
  const [FIRST, SECOND] = SCANNED_NAMES.map(([symbol]) => symbol) as [string, string];
  const NOW = Date.parse('2026-12-07T00:00:00Z');
  const sec = (answer: (url: string) => unknown) =>
    vi.fn(async (url: string | URL | Request, _init?: RequestInit) =>
      Response.json(String(url).endsWith('company_tickers.json') ? { 0: { cik_str: 11, ticker: FIRST }, 1: { cik_str: 22, ticker: SECOND } } : answer(String(url))));

  it('are kept from the one read of each company the annual figures already make, and read back without asking SEC', async () => {
    // FIRST's file is its own; SECOND's comes back as another company's.
    const fetchImpl = sec(() => company({ Revenues: SALES }, 11));
    expect(await keptQuarters(FIRST)).toBeNull();
    await readSecFundamentals({ nowMs: NOW, fetchImpl, spacingMs: 0 });
    const asked = fetchImpl.mock.calls.length;
    expect(fetchImpl.mock.calls.filter(([url]) => /CIK0*11\.json/.test(String(url)))).toHaveLength(1);

    const kept = await keptQuarters(FIRST.toLowerCase());
    expect(kept).toMatchObject({ cik: 11, readAt: new Date(NOW).toISOString() });
    expect(kept!.quarters).toHaveLength(6);
    expect(kept!.newestEnd).toBe('2026-06-30');
    expect(await keptQuarters(SECOND)).toMatchObject({ cik: 22, quarters: [], newestEnd: null });
    expect(await keptQuarters('NOT-SCANNED')).toBeNull();
    expect(fetchImpl.mock.calls).toHaveLength(asked);
  });

  it('are kept by the read of one company\'s own page too', async () => {
    await readSecCompany(FIRST, { nowMs: NOW, fetchImpl: sec(() => company({ Revenues: SALES }, 11)) });
    expect((await keptQuarters(FIRST))!.quarters).toHaveLength(6);
  });

  it('are filled when the page asks for them, even beside a fresh annual reading kept before they began, then once a day', async () => {
    const fetchImpl = sec(() => company({ Revenues: SALES }, 11));
    const factsAsked = () => fetchImpl.mock.calls.filter(([url]) => /companyfacts/.test(String(url))).length;
    // An hour-old annual reading with no quarters beside it, as every company had on the day the quarters shipped.
    store.set(`sec:company:v1:${FIRST}`, { readAt: new Date(NOW - 3_600_000).toISOString(), cik: 11, figures: { periodEnd: '2025-12-31' } });
    await readSecCompany(FIRST, { nowMs: NOW, fetchImpl });
    expect(await keptQuarters(FIRST)).toBeNull();

    await refreshQuarters(FIRST, { nowMs: NOW, fetchImpl });
    expect((await keptQuarters(FIRST))!.quarters).toHaveLength(6);
    await refreshQuarters(FIRST, { nowMs: NOW + 23 * 3_600_000, fetchImpl });
    expect(factsAsked()).toBe(1);
  });

  it('are asked for once an hour at most while SEC does not answer, and never for a name outside the scan', async () => {
    const refused = vi.fn(async () => new Response('', { status: 503 }));
    await refreshQuarters(FIRST, { nowMs: NOW, fetchImpl: refused });
    const asked = refused.mock.calls.length;
    expect(asked).toBeGreaterThan(0);
    await refreshQuarters(FIRST, { nowMs: NOW, fetchImpl: refused });
    await refreshQuarters('NOT-SCANNED', { nowMs: NOW, fetchImpl: refused });
    expect(refused.mock.calls).toHaveLength(asked);
    expect(await keptQuarters(FIRST)).toBeNull();
  });
});
