import { describe, expect, it } from 'vitest';
import { parseCompanyFacts, type CompanyFacts, type FactRow } from '../parse';

const NOW = Date.parse('2026-12-07T00:00:00Z');

/** A full-year flow from a 10-K. */
const year = (end: string, val: number, filed: string, over: Partial<FactRow> = {}): FactRow => ({
  start: `${Number(end.slice(0, 4)) - 1}${end.slice(4)}`,
  end,
  val,
  filed,
  form: '10-K',
  fp: 'FY',
  ...over,
});
/** A balance-sheet figure: an end date and no start. */
const at = (end: string, val: number, filed: string): FactRow => ({ end, val, filed, form: '10-K', fp: 'FY' });

const facts = (concepts: Record<string, FactRow[]>): CompanyFacts => ({
  facts: { 'us-gaap': Object.fromEntries(Object.entries(concepts).map(([name, rows]) => [name, { units: { USD: rows } }])) },
});

const FULL = facts({
  Revenues: [year('2024-12-31', 800, '2025-02-01'), year('2025-12-31', 1000, '2026-02-03')],
  GrossProfit: [year('2025-12-31', 600, '2026-02-03')],
  OperatingIncomeLoss: [year('2025-12-31', 250, '2026-02-03')],
  NetIncomeLoss: [year('2025-12-31', 200, '2026-02-03')],
  NetCashProvidedByUsedInOperatingActivities: [year('2025-12-31', 300, '2026-02-03')],
  PaymentsToAcquirePropertyPlantAndEquipment: [year('2025-12-31', 100, '2026-02-03')],
  CashAndCashEquivalentsAtCarryingValue: [at('2025-12-31', 500, '2026-02-03')],
  LongTermDebtNoncurrent: [at('2025-12-31', 90, '2026-02-03')],
  LongTermDebtCurrent: [at('2025-12-31', 10, '2026-02-03')],
});

describe('parseCompanyFacts', () => {
  it('reads one fiscal year, with its period end and filing date', () => {
    expect(parseCompanyFacts(FULL, NOW)).toEqual({
      periodEnd: '2025-12-31',
      filed: '2026-02-03',
      form: '10-K',
      revenue: 1000,
      revenueGrowth: 25,
      grossMargin: 60,
      operatingMargin: 25,
      netIncome: 200,
      freeCashFlow: 200,
      cash: 500,
      longTermDebt: 100,
    });
  });

  it('reads the change in the share count from one report only, so a split is not new shares', () => {
    const withShares = (...rows: FactRow[]): CompanyFacts => ({ facts: { 'us-gaap': { ...FULL.facts!['us-gaap'], WeightedAverageNumberOfDilutedSharesOutstanding: { units: { shares: rows } } } } });
    // The newest report restates 2024 for a 10-for-1 split; the older one counted a tenth of the shares.
    const restated = withShares(year('2024-12-31', 100, '2025-02-01'), year('2024-12-31', 1000, '2026-02-03'), year('2025-12-31', 1050, '2026-02-03'));
    expect(parseCompanyFacts(restated, NOW)!.sharesGrowth).toBeCloseTo(5);
    const apart = withShares(year('2024-12-31', 100, '2025-02-01'), year('2025-12-31', 1050, '2026-02-03'));
    expect(parseCompanyFacts(apart, NOW)!.sharesGrowth).toBeUndefined();
  });

  it('leaves a figure the year does not carry as null - never an older year, never zero', () => {
    const parsed = parseCompanyFacts(
      facts({
        Revenues: [year('2025-12-31', 1000, '2026-02-03')],
        OperatingIncomeLoss: [year('2023-12-31', 250, '2024-02-03')],
      }),
      NOW,
    )!;
    expect(parsed.operatingMargin).toBeNull();
    expect(parsed.revenueGrowth).toBeNull();
    expect(parsed.grossMargin).toBeNull();
    expect(parsed.freeCashFlow).toBeNull();
    expect(parsed.longTermDebt).toBeNull();
  });

  it('follows a company to the tag it uses now, and ignores quarters inside an annual report', () => {
    const parsed = parseCompanyFacts(
      facts({
        Revenues: [year('2022-12-31', 700, '2023-02-01')],
        RevenueFromContractWithCustomerExcludingAssessedTax: [
          year('2025-12-31', 1000, '2026-02-03'),
          year('2025-12-31', 300, '2026-02-03', { start: '2025-10-01' }),
        ],
        CostOfRevenue: [year('2025-12-31', 400, '2026-02-03')],
      }),
      NOW,
    )!;
    expect(parsed.revenue).toBe(1000);
    expect(parsed.grossMargin).toBe(60);
  });

  it('takes total sales, not the part filed under another tag, for sales, growth and margins', () => {
    const contract = 'RevenueFromContractWithCustomerExcludingAssessedTax';
    const total = [year('2024-12-31', 800, '2025-02-01'), year('2025-12-31', 1000, '2026-02-03')];
    const part = [year('2024-12-31', 300, '2025-02-01'), year('2025-12-31', 330, '2026-02-03')];
    const profit = { OperatingIncomeLoss: [year('2025-12-31', 250, '2026-02-03')] };
    const right = { revenue: 1000, revenueGrowth: 25, operatingMargin: 25 };
    // Affirm's total is under Revenues, NetApp's under contract sales.
    expect(parseCompanyFacts(facts({ [contract]: part, Revenues: total, ...profit }), NOW)).toMatchObject(right);
    expect(parseCompanyFacts(facts({ [contract]: total, Revenues: part, ...profit }), NOW)).toMatchObject(right);
    // An older, larger figure under a tag no longer used does not win over the newest year.
    expect(parseCompanyFacts(facts({ SalesRevenueNet: [year('2023-12-31', 5000, '2024-02-01')], Revenues: total, ...profit }), NOW)).toMatchObject(right);
  });

  it('says sales are not known when the total stopped a year before the part, never the part', () => {
    const contract = 'RevenueFromContractWithCustomerExcludingAssessedTax';
    const part = [year('2024-12-31', 300, '2025-02-01'), year('2024-12-31', 300, '2026-02-03'), year('2025-12-31', 330, '2026-02-03')];
    const total = [year('2023-12-31', 700, '2025-02-01'), year('2024-12-31', 800, '2025-02-01')];
    const income = { NetIncomeLoss: [year('2025-12-31', 200, '2026-02-03')], OperatingIncomeLoss: [year('2025-12-31', 250, '2026-02-03')] };
    expect(parseCompanyFacts(facts({ [contract]: part, Revenues: total, ...income }), NOW)).toMatchObject({ periodEnd: '2025-12-31', revenue: null, revenueGrowth: null, operatingMargin: null, netIncome: 200 });
    // The same total moved to the other tag: no part, so it reads.
    const moved = part.map((row) => ({ ...row, val: row.end === '2025-12-31' ? 1000 : 800 }));
    expect(parseCompanyFacts(facts({ [contract]: moved, Revenues: total, ...income }), NOW)).toMatchObject({ revenue: 1000, revenueGrowth: 25 });
  });

  it('still says so two and three years after the total stopped', () => {
    const contract = 'RevenueFromContractWithCustomerExcludingAssessedTax';
    for (const last of [2024, 2023]) {
      const total = [year(`${last - 1}-12-31`, 800, `${last}-02-01`)];
      const part = [last - 1, last, last + 1, last + 2].filter((y) => y <= 2025).map((y) => year(`${y}-12-31`, 300, `${y + 1}-02-01`));
      expect(parseCompanyFacts(facts({ [contract]: part, Revenues: total, NetIncomeLoss: [year('2025-12-31', 200, '2026-02-03')] }), NOW)).toMatchObject({ periodEnd: '2025-12-31', revenue: null, netIncome: 200 });
    }
  });

  it('reads sales again once a later report gives both tags the same figure', () => {
    const contract = 'RevenueFromContractWithCustomerExcludingAssessedTax';
    const both = [year('2023-12-31', 900, '2024-02-01'), year('2024-12-31', 950, '2025-02-01')];
    const part = [year('2020-12-31', 300, '2021-02-01'), ...both, year('2025-12-31', 1000, '2026-02-03')];
    const total = [year('2020-12-31', 800, '2021-02-01'), ...both];
    expect(parseCompanyFacts(facts({ [contract]: part, Revenues: total }), NOW)).toMatchObject({ periodEnd: '2025-12-31', revenue: 1000 });
  });

  it('takes the amended filing of a year', () => {
    const parsed = parseCompanyFacts(facts({ Revenues: [year('2025-12-31', 1000, '2026-02-03'), year('2025-12-31', 990, '2026-05-01', { form: '10-K/A' })] }), NOW)!;
    expect(parsed).toMatchObject({ revenue: 990, filed: '2026-05-01', form: '10-K/A' });
  });

  it('gives nothing for old figures, quarterly-only filers or another currency', () => {
    expect(parseCompanyFacts(facts({ Revenues: [year('2023-12-31', 1000, '2024-02-03')] }), NOW)).toBeNull();
    expect(parseCompanyFacts(facts({ Revenues: [year('2026-09-30', 1000, '2026-11-01', { form: '10-Q', fp: 'Q3' })] }), NOW)).toBeNull();
    expect(parseCompanyFacts({ facts: { 'us-gaap': { Revenues: { units: { EUR: [year('2025-12-31', 1000, '2026-02-03')] } } } } }, NOW)).toBeNull();
    expect(parseCompanyFacts({}, NOW)).toBeNull();
  });
});
