import { describe, expect, it } from 'vitest';
import { accountsHistory } from '@/lib/sec/history';
import type { CompanyFacts, FactRow } from '@/lib/sec/parse';

const M = 1_000_000;
/** A calendar year's figure, in the annual report filed the February after unless said otherwise. */
const flow = (year: number, val: number, filed = `${year + 1}-02-10`): FactRow => ({ start: `${year}-01-01`, end: `${year}-12-31`, val, filed, form: '10-K', fp: 'FY' });
const held = (year: number, val: number): FactRow => ({ end: `${year}-12-31`, val, filed: `${year + 1}-02-10`, form: '10-K', fp: 'FY' });
const facts = (tags: Record<string, FactRow[]>): CompanyFacts => ({
  facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([tag, rows]) => [tag, { units: { [tag.includes('Shares') ? 'shares' : 'USD']: rows } }])) },
});
const SHARES = 'WeightedAverageNumberOfDilutedSharesOutstanding';
const CONTRACTS = 'RevenueFromContractWithCustomerExcludingAssessedTax';
const YEARS = [2020, 2021, 2022, 2023, 2024, 2025];

describe('accountsHistory', () => {
  it('gives the last five years, oldest first, each figure from its own year', () => {
    const got = accountsHistory(
      facts({
        Revenues: YEARS.map((year, i) => flow(year, (100 + i) * M)),
        NetIncomeLoss: YEARS.map((year, i) => flow(year, (10 + i) * M)),
        NetCashProvidedByUsedInOperatingActivities: YEARS.map((year) => flow(year, 20 * M)),
        PaymentsToAcquirePropertyPlantAndEquipment: YEARS.map((year) => flow(year, 5 * M)),
        ShareBasedCompensation: YEARS.map((year) => flow(year, 2 * M)),
        CostOfRevenue: YEARS.map((year) => flow(year, 40 * M)),
        [SHARES]: YEARS.map((year) => flow(year, 50 * M)),
      }),
    )!;
    expect(got.years.map((year) => year.periodEnd)).toEqual(['2021-12-31', '2022-12-31', '2023-12-31', '2024-12-31', '2025-12-31']);
    expect(got.years.at(-1)).toEqual({ periodEnd: '2025-12-31', sales: 105 * M, grossProfit: 65 * M, netIncome: 15 * M, freeCash: 15 * M, stockPay: 2 * M, dilutedShares: 50 * M, sharesFiled: '2026-02-10' });
    expect(got).toMatchObject({ filed: '2026-02-10', form: '10-K' });
  });

  it('leaves a figure a year does not carry as null, never zero and never the next year over', () => {
    const got = accountsHistory(facts({ Revenues: [2023, 2024, 2025].map((year) => flow(year, 100 * M)), NetIncomeLoss: [flow(2025, 9 * M), flow(2023, 7 * M)] }))!;
    expect(got.years.map((year) => year.netIncome)).toEqual([7 * M, null, 9 * M]);
    expect(got.years[2]).toMatchObject({ freeCash: null, stockPay: null, dilutedShares: null, sharesFiled: null, grossProfit: null });
    expect(got).toMatchObject({ cash: null, debt: null });
  });

  it('stops at a missing year instead of joining the years either side of it', () => {
    const got = accountsHistory(facts({ Revenues: [2020, 2021, 2023, 2024, 2025].map((year) => flow(year, 100 * M)) }))!;
    expect(got.years.map((year) => year.periodEnd)).toEqual(['2023-12-31', '2024-12-31', '2025-12-31']);
  });

  it('takes the total when one report files a part of sales under another tag', () => {
    const got = accountsHistory(facts({ Revenues: [2024, 2025].map((year) => flow(year, 300 * M)), [CONTRACTS]: [2024, 2025].map((year) => flow(year, 100 * M)) }))!;
    expect(got.years.map((year) => year.sales)).toEqual([300 * M, 300 * M]);
  });

  it('gives no total for a year known only by a tag that is a part in another year', () => {
    const got = accountsHistory(facts({ Revenues: [flow(2025, 300 * M)], [CONTRACTS]: [2024, 2025].map((year) => flow(year, 100 * M)) }))!;
    expect(got.years.map((year) => year.sales)).toEqual([null, 300 * M]);
  });

  it('gives no total when the newest report drops the total and keeps only a part of it', () => {
    const got = accountsHistory(facts({ Revenues: [flow(2024, 300 * M)], [CONTRACTS]: [flow(2024, 100 * M), flow(2024, 100 * M, '2026-02-10'), flow(2025, 110 * M)] }))!;
    expect(got.years.map((year) => year.sales)).toEqual([null, null]);
  });

  it('still gives no total two years after the report that showed the part beside it', () => {
    const got = accountsHistory(facts({ Revenues: [flow(2024, 300 * M)], [CONTRACTS]: [flow(2024, 100 * M), ...[2024, 2025, 2026].map((year) => flow(year, (100 + year - 2024) * M, '2027-02-10'))] }))!;
    expect(got.years.map((year) => year.sales)).toEqual([null, null, null]);
  });

  it('uses the restated year, not the larger total from before a division was sold', () => {
    const got = accountsHistory(facts({ Revenues: [flow(2023, 508 * M)], [CONTRACTS]: [flow(2023, 461 * M, '2025-02-10'), flow(2024, 612 * M), flow(2025, 705 * M)] }))!;
    expect(got.years.map((year) => year.sales)).toEqual([461 * M, 612 * M, 705 * M]);
  });

  it('counts debt due within a year once, and bills and commercial paper on top', () => {
    const sales = { Revenues: [flow(2025, 100 * M)] };
    const debt = (tags: Record<string, FactRow[]>) => accountsHistory(facts({ ...sales, ...tags }))!.debt;
    expect(debt({ LongTermDebt: [held(2025, 90 * M)], LongTermDebtCurrent: [held(2025, 10 * M)], CommercialPaper: [held(2025, 5 * M)] })).toBe(95 * M);
    expect(debt({ LongTermDebtNoncurrent: [held(2025, 80 * M)], LongTermDebtCurrent: [held(2025, 10 * M)] })).toBe(90 * M);
    expect(debt({ CommercialPaper: [held(2025, 5 * M)] })).toBeNull();
    expect(debt({ LongTermDebt: [held(2024, 90 * M)] })).toBeNull();
  });

  it('counts the part due within a year once when short-term borrowings hold it too', () => {
    const debt = (tags: Record<string, number>) => accountsHistory(facts({ Revenues: [flow(2025, 100 * M)], ...Object.fromEntries(Object.entries(tags).map(([tag, val]) => [tag, [held(2025, val * M)]])) }))!.debt;
    // The same figure under both tags.
    expect(debt({ LongTermDebtNoncurrent: 80, LongTermDebtCurrent: 10, ShortTermBorrowings: 10 })).toBe(90 * M);
    // Borrowings that hold it, with commercial paper on top.
    expect(debt({ LongTermDebtNoncurrent: 80, LongTermDebtCurrent: 10, ShortTermBorrowings: 14, CommercialPaper: 4 })).toBe(94 * M);
    // Only the whole and the later part are filed.
    expect(debt({ LongTermDebt: 90, LongTermDebtNoncurrent: 80, ShortTermBorrowings: 10 })).toBe(90 * M);
    // Too small to hold it: something else.
    expect(debt({ LongTermDebtNoncurrent: 80, LongTermDebtCurrent: 10, ShortTermBorrowings: 3 })).toBe(93 * M);
    expect(debt({ LongTermDebtNoncurrent: 80, ShortTermBorrowings: 7 })).toBe(87 * M);
  });

  it('is null for a company with no US-dollar annual figures', () => {
    expect(accountsHistory({ facts: { 'ifrs-full': {} } })).toBeNull();
    expect(accountsHistory({ facts: { 'us-gaap': { Revenues: { units: { EUR: [flow(2025, 100 * M)] } } } } })).toBeNull();
  });
});
