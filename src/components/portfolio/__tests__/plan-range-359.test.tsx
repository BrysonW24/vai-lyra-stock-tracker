// @vitest-environment jsdom
/** Row 359: a plan can hold an optional second level, and the holding card says whether the price is inside that range. */
import { describe, expect, it } from 'vitest';
import { isBlank, normalisePlan, planStatus, type HoldingPlan, type PlanRead } from '@/lib/holding-plans';

const read = (over: Partial<HoldingPlan>): PlanRead => ({
  state: 'ready',
  plans: new Map([['NVDA', { symbol: 'NVDA', reason: '', level: null, reviewDate: null, ...over }]]),
});
const text = (r: PlanRead, price: number) => planStatus(r, 'NVDA', price, 'USD', '2026-12-07', { splits: [] }).text;

describe('a plan with a range', () => {
  it('says inside, above or below, whichever end was typed first', () => {
    const r = read({ level: 140, levelTo: 120 });
    expect(text(r, 130)).toMatch(/^Inside your range of .*120.* to .*140/);
    expect(text(r, 150)).toMatch(/^Above your range/);
    expect(text(r, 100)).toMatch(/^Below your range/);
    expect(text(r, Number.NaN)).toMatch(/price unavailable$/);
  });

  it('keeps single-level plans as they were', () => {
    expect(text(read({ level: 120 }), 130)).toMatch(/^Above your level of/);
  });

  it('keeps a second level only beside a first, and counts it as content', () => {
    expect(normalisePlan({ symbol: 'NVDA', level: 100, levelTo: 120 })?.levelTo).toBe(120);
    expect(normalisePlan({ symbol: 'NVDA', levelTo: 120 })?.levelTo).toBeUndefined();
    expect(isBlank({ symbol: 'NVDA', reason: '', level: null, reviewDate: null })).toBe(true);
  });
});
