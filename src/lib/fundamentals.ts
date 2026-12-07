/**
 * Lyra's quality score for a company (0 to 80), from its own filed figures: revenue growth 40% (counted
 * up to 50%), gross margin 30% (counted up to 100%), free cash flow margin 30% (counted from 0 to 100%). The growth cap is
 * why the top is 80: 20 from growth, 30 and 30 from the margins.
 */
export const QUALITY_MAX = 80;

export function qualityScore(figures: { revenueGrowthYoY: number; grossMargin: number; freeCashFlow: number; revenue: number }): number {
  const growth = Math.min(figures.revenueGrowthYoY, 50);
  const cashMargin = Math.min(Math.max((figures.freeCashFlow / figures.revenue) * 100, 0), 100);
  return Math.min(Math.max(growth * 0.4 + Math.min(figures.grossMargin, 100) * 0.3 + cashMargin * 0.3, 0), 100);
}
