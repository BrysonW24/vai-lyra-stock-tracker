import { describe, expect, it } from 'vitest';
import type { CompanyFacts } from '../parse';
import { profitYears } from '../profit-steps';

/** A made-up company in the shape SEC's company facts answer with. No reply here was fetched from SEC. */
const year = (y: number, val: number, filedIn = y + 1) => ({ start: `${y}-01-01`, end: `${y}-12-31`, val, filed: `${filedIn}-02-10`, accn: `A-${filedIn}`, fp: 'FY', form: '10-K', fy: y });
const company = (tags: Record<string, unknown[]>) => ({ facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([tag, rows]) => [tag, { units: { USD: rows } }])) } }) as unknown as CompanyFacts;
const ACCOUNTS = { Revenues: [year(2024, 90), year(2025, 130)], GrossProfit: [year(2024, 60), year(2025, 97)], OperatingIncomeLoss: [year(2024, 50), year(2025, 80.5)], NetIncomeLoss: [year(2024, 48), year(2025, 72)] };

describe('where a year of sales went', () => {
  it('gives the newest year first, each from its own report', () => {
    expect(profitYears(company(ACCOUNTS))).toEqual([
      { periodEnd: '2025-12-31', sales: 130, gross: 97, operating: 80.5, profit: 72, filing: { form: '10-K', filed: '2026-02-10', accession: 'A-2026' } },
      { periodEnd: '2024-12-31', sales: 90, gross: 60, operating: 50, profit: 48, filing: { form: '10-K', filed: '2025-02-10', accession: 'A-2025' } },
    ]);
  });

  it('never mixes two reports: a line the newest report of a year leaves out is not known', () => {
    // 2024's sales and profit were given again a year later, its costs were not.
    const again = { ...ACCOUNTS, Revenues: [year(2024, 88, 2026), year(2025, 130)], NetIncomeLoss: [year(2024, 47, 2026), year(2025, 72)] };
    expect(profitYears(company(again))[1]).toMatchObject({ sales: 88, gross: null, operating: null, profit: 47 });
  });

  it('works out the cost of making it from the whole cost of sales, never from the cost of goods alone', () => {
    const { GrossProfit: _left, ...rest } = ACCOUNTS;
    expect(profitYears(company({ ...rest, CostOfRevenue: [year(2025, 33)] }))[0]!.gross).toBe(97);
    expect(profitYears(company({ ...rest, CostOfGoodsAndServicesSold: [year(2025, 33)] }))[0]!.gross).toBeNull();
  });
});
