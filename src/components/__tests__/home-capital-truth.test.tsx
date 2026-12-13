// @vitest-environment jsdom
/** Row 454 (V4-128): the home capital card never shows A$0.00 while the book is read, and names US$ beside an A$ account. */
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));
vi.mock('@/components/GoalTargetEditor', () => ({ GoalTargetEditor: () => null }));

import { GoalCockpit, namedMoney } from '@/components/GoalCockpit';
import { SoloCommandLayout } from '@/components/SoloCommandLayout';
import { computeGoalProgress } from '@/lib/goal';
import { demoDashboardData } from '@/lib/demo-data';
import { buildSoloMarketDashboard } from '@/lib/local-dashboard';
import { addLocalHolding } from '@/lib/local-portfolio';
import { beginPriceRead } from '@/lib/solo-prices-reading';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the capital card in another currency', () => {
  const goal = computeGoalProgress({ equity: 773, investedBasis: 700, cashAvailable: 0, monthlyContribution: 0, currency: 'USD' });

  it('names US$ on every figure and says the total is not converted', () => {
    const { container } = render(<GoalCockpit goal={goal} actions={[]} baseCurrency="USD" accountCurrency="AUD" />);
    const text = container.textContent ?? '';
    expect(text).toContain('US$773.00');
    expect(text).not.toMatch(/(^|[^S])\$773/);
    expect(container.querySelector('[data-currency-note]')?.textContent).toBe(
      'Shown in USD, the currency of these holdings. Your account currency is AUD; this total is not converted.',
    );
    expect(text).not.toMatch(/ahead of pace|milestone/i);
  });

  it('is unchanged when the book is in the account currency', () => {
    const { container } = render(<GoalCockpit goal={goal} actions={[]} baseCurrency="USD" accountCurrency="USD" />);
    expect(container.textContent).toContain('$773.00');
    expect(container.textContent).not.toContain('US$');
    expect(container.querySelector('[data-currency-note]')).toBeNull();
  });

  it('formats a loss with the sign before the currency', () => {
    expect(namedMoney(-5, 'USD')).toBe('-US$5.00');
    expect(namedMoney(5, 'AUD')).toBe('A$5.00');
  });
});

describe('the Solo capital card while prices are read', () => {
  it('shows a placeholder, not A$0.00, until the first price read ends', async () => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    });
    Object.defineProperty(window, 'localStorage', { configurable: true, value: localStorage });
    // These cards are widgets the reader has added to Home (off until then since 0.311.0).
    stored.set('lyra.commandLayout.v2', JSON.stringify({ order: ['goal-cockpit'], hidden: [], seen: ['goal-cockpit'] }));
    vi.stubGlobal('fetch', async () => new Response('{}'));
    // A name outside the scan, so it has no price until a quote is read.
    addLocalHolding({ symbol: 'ZZQX', quantity: 10, averageBuyPrice: 50 });
    const endRead = beginPriceRead();
    const data = buildSoloMarketDashboard(demoDashboardData, demoDashboardData.signals);
    const sections = [{ id: 'goal-cockpit', title: 'goal', node: null }];
    const props = { sourceData: data, market: {}, sections } as unknown as Parameters<typeof SoloCommandLayout>[0];
    const view = render(<SoloCommandLayout {...props} />);
    expect(view.container.querySelector('[data-capital-placeholder]')).toBeTruthy();
    expect(view.container.textContent).not.toMatch(/\$0\.00|ahead of pace/i);
    act(() => endRead());
    await waitFor(() => expect(view.container.querySelector('[data-capital-placeholder]')).toBeNull());
  });
});
