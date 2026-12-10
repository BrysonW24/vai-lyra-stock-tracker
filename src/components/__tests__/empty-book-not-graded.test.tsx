// @vitest-environment jsdom
/** Row 489: cash entered and no holdings is not graded - no pace verdict and no red "0 urgent" chip. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/components/GoalTargetEditor', () => ({ GoalTargetEditor: () => null }));

import { GoalCockpit } from '@/components/GoalCockpit';
import { computeGoalProgress } from '@/lib/goal';
import type { PortfolioAction } from '@/lib/portfolio-actions';

afterEach(cleanup);

const goal = computeGoalProgress({ equity: 500, investedBasis: 0, cashAvailable: 500, monthlyContribution: 20 });
const deployCash: PortfolioAction = { id: 'cash', kind: 'deploy_cash', urgency: 'watch', priority: 1, title: 'All of your account is cash', detail: '100% of your account is cash.' } as unknown as PortfolioAction;

const draw = (noHoldings: boolean) => render(<GoalCockpit goal={goal} actions={[deployCash]} noHoldings={noHoldings} />).container.textContent ?? '';

describe('a book with cash and no holdings', () => {
  it('has a pace verdict on the old code path to prove the setup grades something', () => {
    expect(goal.pace).toBe('on_track');
    expect(draw(false)).toMatch(/on track/i);
  });

  it('draws no pace verdict and no urgent chip', () => {
    const text = draw(true);
    expect(text).not.toMatch(/on track|ahead|behind/i);
    expect(text).not.toMatch(/\d urgent/);
  });

  it('never draws a "0 urgent" chip even with holdings', () => {
    expect(draw(false)).not.toContain('0 urgent');
  });
});
