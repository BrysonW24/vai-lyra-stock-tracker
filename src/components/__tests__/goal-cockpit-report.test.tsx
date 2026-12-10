import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children?: ReactNode }) => createElement('a', { href }, children),
}));

import { GoalCockpit } from '@/components/GoalCockpit';
import { computeGoalProgress } from '@/lib/goal';
import type { PortfolioAction } from '@/lib/portfolio-actions';

/**
 * Row 125: the Today page shows the cockpit as a report. Home keeps main's own wording; Today reads
 * as facts about the holdings, with no call to act.
 */
const goal = computeGoalProgress({ equity: 12_000, investedBasis: 10_000 });
const actions: PortfolioAction[] = [
  { id: 'a', kind: 'cut_loss', urgency: 'urgent', priority: 90, symbol: 'NVDA', title: 'NVDA below its stop', detail: 'Down 12% from cost.' },
];

const html = (report: boolean) => renderToStaticMarkup(createElement(GoalCockpit, { goal, actions, report }));

describe('GoalCockpit report wording', () => {
  it('keeps main\'s heading and count on Home', () => {
    const out = html(false);
    expect(out).toContain('Flagged on your book');
    expect(out).toMatch(/1 urgent/);
    expect(out).not.toContain('On your holdings');
  });

  it('reads as a report on Today', () => {
    const out = html(true);
    expect(out).toContain('On your holdings');
    expect(out).toMatch(/1 reached/);
    expect(out).not.toMatch(/Flagged on your book|to act on/);
  });
});
