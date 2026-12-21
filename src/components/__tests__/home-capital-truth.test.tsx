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
import { saveOnboardingSummary, type OnboardingSummary } from '@/lib/onboarding-summary';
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
    // These cards are widgets the reader has added to Home (off until then since 14 Dec).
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

describe('the currency notice on Solo Home', () => {
  const NOTICE = "Your currency isn't set.";
  const home = async (setUp: () => void = () => {}) => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    });
    Object.defineProperty(window, 'localStorage', { configurable: true, value: localStorage });
    stored.set('lyra.commandLayout.v2', JSON.stringify({ order: ['needs-you', 'goal-cockpit'], hidden: [], seen: ['needs-you', 'goal-cockpit'] }));
    vi.stubGlobal('fetch', async () => new Response('{}'));
    setUp();
    const data = buildSoloMarketDashboard(demoDashboardData, demoDashboardData.signals);
    const sections = [{ id: 'needs-you', title: 'needs', node: null }, { id: 'goal-cockpit', title: 'goal', node: null }];
    const { container } = render(<SoloCommandLayout {...({ sourceData: data, market: {}, sections } as unknown as Parameters<typeof SoloCommandLayout>[0])} />);
    // The book has been read, and both cards are drawn.
    await waitFor(() => expect(container.querySelector('[data-capital-placeholder]')).toBeNull());
    // A line's last words are kept together with a no-break space, which would hide the notice from every test here.
    return (container.textContent ?? '').replace(/\u00a0/g, ' ');
  };

  it('says nothing to a reader who has entered nothing', async () => {
    const text = await home();
    expect(text).toContain('Your goal and cash');
    expect(text).not.toContain(NOTICE);
  });

  it('says nothing about cash to a reader who has holdings and no cash', async () => {
    const text = await home(() => addLocalHolding({ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }));
    expect(text).toContain('Your goal and cash');
    expect(text).not.toContain(NOTICE);
  });

  it('is there once cash is saved with no currency', async () => {
    expect(await home(() => void saveOnboardingSummary({ onboarded: true, tradedBefore: 'no', portfolioCount: 0, watchlistCount: 0, capital: { cashAvailable: 500 } } as unknown as OnboardingSummary))).toContain(NOTICE);
  });
});
