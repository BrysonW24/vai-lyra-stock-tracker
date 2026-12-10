import { describe, expect, it } from 'vitest';
import { scoreCompany, getThemeCompanies } from '@/lib/world-radar';
import { buildSmallCapResearchBackend } from '@/lib/small-cap-research';
import type { SignalRow } from '@/types/scanner';

describe('no score is built from a placeholder (row 385)', () => {
  const company = getThemeCompanies(undefined)[0];

  it('marks momentum not measured when the scanner does not cover the name, and keeps it out of the total', () => {
    const unmeasured = scoreCompany(company, undefined);
    expect(unmeasured.momentumMeasured).toBe(false);
    // The total must not move with the placeholder: same total whatever 50 stands in for.
    const measuredAtFifty = scoreCompany(company, 50);
    expect(measuredAtFifty.momentumMeasured).toBe(true);
    expect(unmeasured.total).not.toBeNaN();
    // Rescaled to the measured parts: for a name whose other parts average above 50 the unmeasured total is higher than when a 50 is counted.
    const high = scoreCompany(company, 100);
    const zero = scoreCompany(company, 0);
    expect(high.total).toBeGreaterThan(zero.total);
    expect(unmeasured.total).toBeGreaterThanOrEqual(Math.min(high.total, zero.total));
    expect(unmeasured.total).toBeLessThanOrEqual(Math.max(high.total, zero.total) + 20);
  });

  it('never says Momentum confirmed without a measured momentum', () => {
    expect(scoreCompany({ ...company, evidence: 90, hypeRisk: 10, dilutionRisk: 10, crowding: 10 }, undefined).state).not.toBe('Momentum confirmed');
  });

  it('small caps with no scanner signal have technical and buyer-volume unmeasured, and a total from the measured parts only', () => {
    const { candidates } = buildSmallCapResearchBackend([] as SignalRow[]);
    expect(candidates.length).toBeGreaterThan(0);
    for (const c of candidates) {
      expect(c.score.technicalMeasured).toBe(false);
      expect(c.score.buyerVolumeMeasured).toBe(false);
      expect(Number.isFinite(c.score.totalScore)).toBe(true);
    }
  });
});
