/**
 * Where a year's sales went, from the company's own yearly report - pure. The four figures of one year must come from
 * one filing: a later report can move a cost from one line to another, and lines from two reports would not add up.
 */
import { salesYears } from './history';
import { NET_INCOME, annual, days, type CompanyFacts } from './parse';

export interface ProfitYear {
  /** The fiscal year's last day, YYYY-MM-DD. */
  periodEnd: string;
  /** Null, as profit is, when the filing gives no figure that is clearly the total. US dollars. */
  sales: number | null;
  /** Sales less the cost of making what was sold. Null when the report does not give it. */
  gross: number | null;
  /** Gross less the cost of running the company. Null when the report does not give it. */
  operating: number | null;
  /** Below nought is a loss. */
  profit: number | null;
  filing: { form: string; filed: string; accession: string | null } | null;
}

/** This year and the two before, newest first. */
export function profitYears(facts: CompanyFacts, maxYears = 3): ProfitYear[] {
  return salesYears(facts, maxYears).reverse().map(({ periodEnd, sales, filing }) => {
    const inFiling = (concepts: string[]) => {
      for (const concept of concepts) {
        const point = annual(facts, concept).find((entry) => Math.abs(days(entry.end, periodEnd)) <= 7 && entry.filed === filing?.filed && (entry.accn ?? null) === filing.accession);
        if (point) return point.val;
      }
      return null;
    };
    // Only a tag that means the whole cost: the cost of goods alone can leave out services, and would be told as running costs.
    const cost = inFiling(['CostOfRevenue']);
    return {
      periodEnd, sales, filing,
      gross: inFiling(['GrossProfit']) ?? (sales !== null && cost !== null ? sales - cost : null),
      operating: inFiling(['OperatingIncomeLoss']),
      profit: inFiling(NET_INCOME),
    };
  });
}
