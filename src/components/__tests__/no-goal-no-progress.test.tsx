// @vitest-environment jsdom
/** Row 510 (V5-061): a visitor who set no goal is shown no progress toward a number nobody chose. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/components/GoalTargetEditor', () => ({ GoalTargetEditor: () => <button type="button">Set a goal</button> }));

import { GoalCockpit } from '@/components/GoalCockpit';
import { computeGoalProgress } from '@/lib/goal';

afterEach(cleanup);
const text = (goal: ReturnType<typeof computeGoalProgress>, canSetTarget = true) =>
  render(<GoalCockpit goal={goal} actions={[]} canSetTarget={canSetTarget} />).container.textContent ?? '';

describe('no goal set', () => {
  const none = computeGoalProgress({ equity: 1336.31, investedBasis: 1000, cashAvailable: 300, monthlyContribution: 0 });
  it('shows the value and a way to set a goal, with no target, percent, remainder or top-up nudge', () => {
    const t = text(none);
    expect(t).toContain('$1,336.31');
    expect(t).toContain('Set a goal');
    expect(t).not.toMatch(/milestone|2,500|\d+%\s*(there)?\s*\$|to go|top-up|on track|ahead|behind/i);
  });
  it('still draws progress when the reader set a target', () => {
    const t = text(computeGoalProgress({ equity: 1336.31, investedBasis: 1000, cashAvailable: 300, monthlyContribution: 0, targetAmount: 5000 }));
    expect(t).toContain('$5,000.00');
    expect(t).toContain('to go');
  });
});
