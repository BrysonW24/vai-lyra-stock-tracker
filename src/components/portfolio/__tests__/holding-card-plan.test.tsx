// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { planStatus, planTag, type HoldingPlan, type PlanRead } from '@/lib/holding-plans';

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

/** The plan in a few words on the row (portfolio.html; tags ruled by Lyra-comms, D3). */
describe('the plan tag on a holding row', () => {
  const tag = (read: PlanRead) => planTag(read, 'NVDA', 'USD', '2026-12-07', { splits: [] });

  it('says a review has come due first, as a caution', () => {
    expect(tag(plan({ level: 430, reviewDate: '2026-12-01' }))).toEqual({ text: 'Review due', kind: 'caution' });
  });

  it('names the level, whole dollars when it is whole, else the review date', () => {
    expect(tag(plan({ level: 430 }))).toEqual({ text: 'Plan: level US$430', kind: 'info' });
    expect(tag(plan({ level: 127.5 }))?.text).toBe('Plan: level US$127.50');
    expect(tag(plan({ level: 400, levelTo: 380 }))?.text).toBe('Plan: US$380 to US$400');
    expect(tag(plan({ reviewDate: '2027-01-15' }))).toEqual({ text: 'Plan: review 15 Jan', kind: 'info' });
    expect(tag(plan({ reason: 'chips' }))?.text).toBe('Plan saved');
  });

  it('shows nothing without a plan, while the plans are read, or when they could not be', () => {
    expect(tag({ state: 'ready', plans: new Map() })).toBeNull();
    expect(tag({ state: 'loading', plans: new Map() })).toBeNull();
    expect(tag({ state: 'unreadable', plans: new Map() })).toBeNull();
  });
});
