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

// Cash and no holdings, with a goal set: the case where a pace verdict would otherwise be drawn.
const goal = computeGoalProgress({ equity: 500, investedBasis: 0, cashAvailable: 500, monthlyContribution: 20, targetAmount: 1000 });
// The control: a book with money invested and the same goal. The old path really prints a verdict here.
const investedGoal = computeGoalProgress({ equity: 1000, investedBasis: 800, cashAvailable: 200, monthlyContribution: 100, targetAmount: 2000 });
const deployCash: PortfolioAction = { id: 'cash', kind: 'deploy_cash', urgency: 'opportunity', priority: 1, title: 'All of your account is cash', detail: '100% of your account is cash.' };

const draw = (noHoldings: boolean) => render(<GoalCockpit goal={goal} actions={[deployCash]} noHoldings={noHoldings} />).container.textContent ?? '';

describe('a book with cash and no holdings', () => {
  it('control: a book with invested money and a goal prints a pace verdict', () => {
    const text = render(<GoalCockpit goal={investedGoal} actions={[]} noHoldings={false} />).container.textContent ?? '';
    expect(text).toMatch(/ahead of pace|on track|behind pace/i);
  });

  it('with cash only and a goal, the verdict would be drawn on the old path (noHoldings false) and is hidden with noHoldings', () => {
    expect(goal.targetIsMilestone).toBe(false);
    expect(draw(false)).toMatch(/ahead of pace|on track|behind pace|set a top-up for pace/i);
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
