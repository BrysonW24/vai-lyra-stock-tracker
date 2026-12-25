/** The real goal on the Test an idea page: ahead or behind in the same words and shape, and every state it can be in. */
import { describe, expect, it } from 'vitest';
import type { SavedGoal } from '@/lib/goal-input';
import type { GoalNow } from '@/lib/goal-now';
import { standingOn } from '@/lib/goal';
import { loopGoal } from '@/lib/loop/goal';

const TODAY = '2026-12-24';
const goal = { kind: 'amount', targetValue: 100_000, targetDate: '2030-06-23', startAmount: 30_000, startDate: '2026-06-23', monthlyAddition: 500, currency: 'AUD' } as SavedGoal;
const now = (amount: number, over: Partial<GoalNow> = {}): GoalNow => ({ amount, currency: 'AUD', note: null, empty: false, uncounted: false, ...over });
const read = (amount: number, over: Partial<Parameters<typeof loopGoal>[0]> = {}) => loopGoal({ saved: { state: 'saved', goal }, live: true, unread: false, now: now(amount), today: TODAY, ...over });
const expected = standingOn(goal, TODAY, 30_000).expected as number;

describe('the goal card', () => {
  it('says ahead, by the gap, with what they have past the path mark', () => {
    const shown = read(expected + 2300);
    expect(shown).toMatchObject({ state: 'standing', label: 'Ahead of your path', figure: 'A$2,300' });
    if (shown.state !== 'standing') throw new Error('no standing');
    expect(shown.bar?.have).toBeGreaterThan(shown.bar?.path ?? 1);
    expect(shown.bar?.have).toBeLessThanOrEqual(1);
    expect(shown.since.day).toBe('2026-06-23');
  });

  it('says behind in the same shape, with the gap as plain and as large', () => {
    const ahead = read(expected + 2300);
    const behind = read(expected - 2300);
    expect(behind).toMatchObject({ state: 'standing', label: 'Behind your path', figure: 'A$2,300' });
    if (behind.state !== 'standing' || ahead.state !== 'standing') throw new Error('no standing');
    expect(Object.keys(behind).sort()).toEqual(Object.keys(ahead).sort());
    expect(behind.bar?.path).toBeGreaterThan(behind.bar?.have ?? 1);
    expect(behind.bar?.path).toBeLessThanOrEqual(1);
  });

  it('counts money in less than they started with as a minus, never as nothing', () => {
    const shown = read(28_000);
    if (shown.state !== 'standing') throw new Error('no standing');
    expect(shown.since.change).toBe('-A$2,000');
  });

  it('keeps no goal, a goal that was not read and a visitor apart', () => {
    expect(read(40_000, { saved: { state: 'none' } })).toEqual({ state: 'none' });
    expect(read(40_000, { saved: { state: 'unread' } })).toEqual({ state: 'unread' });
    expect(read(40_000, { unread: true })).toEqual({ state: 'unread' });
    expect(read(40_000, { saved: { state: 'signed_out' } })).toEqual({ state: 'signed_out' });
    expect(read(40_000, { live: false })).toEqual({ state: 'signed_out' });
  });

  it('gives the reason and no figure when holdings could not be added up, or are in another currency', () => {
    const uncounted = read(0, { now: now(0, { uncounted: true }) });
    const other = read(0, { now: now(40_000, { currency: 'USD' }) });
    for (const shown of [uncounted, other]) {
      expect(shown.state).toBe('no_standing');
      if (shown.state === 'no_standing') expect(shown.lines.length).toBeGreaterThan(0);
    }
  });
});
