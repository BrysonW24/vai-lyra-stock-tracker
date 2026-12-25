import { describe, expect, it } from 'vitest';
import { holdingHealth } from '@/lib/sec/holding-health';
import type { AnnualFigures } from '@/lib/sec/parse';

const FIGURES = {
  periodEnd: '2025-12-31', filed: '2026-02-10', form: '10-K', revenue: 100, revenueGrowth: 10, netIncome: 5,
  freeCashFlow: 5, longTermDebt: 10, cash: 20, sharesGrowth: 9,
} as unknown as AnnualFigures;
const reading = (figures: AnnualFigures | null, more = {}) => ({ readAt: '2026-12-25T00:00:00Z', figures, ...more });

describe("a holding's health line", () => {
  it('counts the checks passed and names the year they are for', () => {
    expect(holdingHealth('NVDA', reading(FIGURES))).toEqual({ words: '4 of 5 checks pass', year: 'Year to 31 Dec 2025', passed: 4, known: 5 });
  });

  it('counts only what the filing could answer, and says what it could not', () => {
    const row = holdingHealth('NVDA', reading({ ...FIGURES, sharesGrowth: null } as unknown as AnnualFigures));
    expect(row).toEqual({ words: '4 of 4 checks pass', year: 'Year to 31 Dec 2025, 1 not in the filing', passed: 4, known: 4 });
  });

  it('gives no count, and so no dots, on too few figures', () => {
    const row = holdingHealth('NVDA', reading({ ...FIGURES, sharesGrowth: null, revenueGrowth: null, longTermDebt: null } as unknown as AnnualFigures));
    expect(row).toEqual({ words: 'Too few figures in the filing to check', year: 'Year to 31 Dec 2025' });
  });

  it('says why a name has no checks, and never that it failed them', () => {
    expect(holdingHealth('CBA.AX', null)).toEqual({ words: 'No checks for ASX shares yet' });
    expect(holdingHealth('SHEL.L', null)).toEqual({ words: 'No checks for shares listed outside the US yet' });
    expect(holdingHealth('NVDA', undefined)).toEqual({ words: 'Accounts not read yet' });
    expect(holdingHealth('SPY', reading(null))).toEqual({ words: 'No recent yearly accounts with the SEC' });
    expect(holdingHealth('NVDA', reading(null, { unclear: true }))).toEqual({ words: "The SEC's records do not point to one company" });
  });
});
