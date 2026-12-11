// @vitest-environment jsdom
/** Row 610 (V9-D032): signed out with no book, /today says there is no book once, and a block of scan setups is not called "your data". */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/components/GoalTargetEditor', () => ({ GoalTargetEditor: () => null }));

import { GoalCockpit } from '@/components/GoalCockpit';
import { NextBestActions } from '@/components/NextBestActions';
import { computeGoalProgress } from '@/lib/goal';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(cleanup);

const empty = computeGoalProgress({ equity: 0, investedBasis: 0, cashAvailable: 0, monthlyContribution: 0, targetAmount: 1000 });
const text = (node: ReturnType<typeof render>) => node.container.textContent ?? '';

describe('an empty book on the Today report', () => {
  it('the goal card does not say there are no positions (the book line already said there is no book)', () => {
    const out = text(render(<GoalCockpit report goal={empty} actions={[]} isEmptyState />));
    expect(out).not.toMatch(/no positions/i);
    expect(out).not.toMatch(/no holdings added/i);
    expect(out).toContain('to go');
  });

  it.each([0, 500])('does not repeat the empty book when no goal is set and cash is %s', (cash) => {
    const noGoal = computeGoalProgress({ equity: cash, investedBasis: 0, cashAvailable: cash, monthlyContribution: 0, targetAmount: null });
    const out = text(render(<GoalCockpit report goal={noGoal} actions={[]} noHoldings isEmptyState={cash === 0} />));
    expect(out).toContain('Your capital');
    expect(out).not.toMatch(/no positions/i);
  });

  it('does not repeat the empty book with a cash-only account target', () => {
    const cashOnly = computeGoalProgress({ equity: 500, investedBasis: 0, cashAvailable: 500, monthlyContribution: 0, targetAmount: 1000 });
    const out = text(render(<GoalCockpit report goal={cashOnly} actions={[]} noHoldings />));
    expect(out).toContain('to go');
    expect(out).not.toMatch(/no positions/i);
  });

  it('off the Today report the goal card keeps its own words', () => {
    expect(text(render(<GoalCockpit goal={empty} actions={[]} isEmptyState />))).toMatch(/no positions/i);
  });

  it('with no book and no watchlist the setups block is named for what it is', () => {
    const out = text(render(<NextBestActions report signals={demoDashboardData.signals} portfolio={[]} watchlist={[]} />));
    expect(out).not.toBe("");
    {
      expect(out).toContain('Setups Lyra found today');
      expect(out).not.toMatch(/also in your data/i);
    }
  });

  it('with a watchlist the block keeps "Also in your data"', () => {
    const sym = demoDashboardData.signals[0].symbol;
    const out = text(render(<NextBestActions report signals={demoDashboardData.signals} portfolio={[]} watchlist={[{ symbol: sym } as never]} />));
    expect(out).toMatch(/also in your data/i);
  });
});
