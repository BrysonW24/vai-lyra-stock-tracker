// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { planStatus, type HoldingPlan, type PlanRead } from '@/lib/holding-plans';

const plan = (over: Partial<HoldingPlan>): PlanRead => ({
  state: 'ready',
  plans: new Map([['NVDA', { symbol: 'NVDA', reason: '', level: null, reviewDate: null, ...over }]]),
});
const text = (read: PlanRead, price = 130) => planStatus(read, 'NVDA', price, 'USD', '2026-12-07', { splits: [] }).text;

afterEach(cleanup);

describe('where a holding stands against its plan', () => {
  it('reports the price against the level the reader set', () => {
    expect(text(plan({ level: 120 }))).toMatch(/^Above your level of .*120/);
    expect(text(plan({ level: 120 }), 100)).toMatch(/^Below your level of/);
    expect(text(plan({ level: 120 }), 120)).toMatch(/^At your level of/);
    expect(text(plan({ level: 120 }), Number.NaN)).toMatch(/price unavailable$/);
  });

  it('puts a review that has come due first', () => {
    expect(text(plan({ level: 120, reviewDate: '2026-12-01' }))).toMatch(/^Review due · Above your level/);
    expect(text(plan({ reviewDate: '2027-01-15' }))).toBe('Review date 2027-01-15');
  });

  it('says when there is no plan or it could not be read', () => {
    expect(text({ state: 'ready', plans: new Map() })).toBe('No plan written yet');
    expect(text({ state: 'unreadable', plans: new Map() })).toBe('Plan data unavailable');
  });

  it('never tells the reader to act', () => {
    render(<p>{text(plan({ level: 120, reviewDate: '2026-12-01' }), 90)}</p>);
    expect(screen.queryByText(/buy|sell|consider|recommend|trim|add/i)).toBeNull();
  });
});
