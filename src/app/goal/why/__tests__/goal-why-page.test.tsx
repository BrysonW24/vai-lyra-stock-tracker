/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { isValidElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalWhy, PathNow } from '@/lib/goal-why';

const at = vi.hoisted(() => ({ data: {} as Record<string, unknown>, saved: {} as Record<string, unknown>, money: null as unknown, months: null as unknown, why: {} as Partial<GoalWhy> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/goal/why' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => at.data }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => at.money }));
vi.mock('@/lib/goal-saved', () => ({ readSavedGoal: async () => at.saved }));
vi.mock('@/lib/goal-months-read', () => ({ readGoalMonths: async () => at.months }));
// The closes are read by goal-why-read, which has its own tests. Here a share has no first price.
vi.mock('@/lib/goal-why-read', () => ({
  readGoalWhy: async ({ path, today }: { path: PathNow; today: string }): Promise<GoalWhy> => ({ path, today, added: { said: 2_500, assumed: 3_000, unanswered: [], asking: false, neverAsked: 0 }, shares: { unread: { symbol: 'BHP.AX', missing: 'first price' } }, indexes: [], pathGrew: 4_000, pathPct: 5, rest: null, ...at.why }),
}));
const { default: Page } = await import('../page');

const goal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 500, additionDay: 24, currency: 'AUD' };
/** The reason is an async part of the page: found and awaited, since this renderer can't. */
async function reasonOf(node: ReactNode): Promise<ReactNode> {
  const all: unknown[] = [node];
  for (const next of all) {
    if (Array.isArray(next)) all.push(...next);
    else if (isValidElement<Record<string, unknown>>(next)) {
      if (typeof next.type === 'function' && next.type.name === 'Reason') return (next.type as unknown as (props: object) => Promise<ReactNode>)(next.props);
      all.push(next.props.children);
    }
  }
  throw new Error('no reason on the page');
}
const text = () => document.body.textContent ?? '';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T03:00:00Z') });
  at.data = { mode: 'supabase', portfolio: [], signals: [] };
  at.saved = { state: 'saved', goal };
  at.money = { baseCurrency: 'AUD', cashAvailable: 87_100 };
  at.months = { months: [], differs: true, keeps: true };
  at.why = {};
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('/goal/why', () => {
  it('leaves the loaded part drawn when a price is missing', async () => {
    render(await reasonOf(await Page()));
    expect(text()).toContain('BHP.AX has no price for 24 Jun.');
    expect(text()).toContain('A$2,500 of A$3,000');
  });

  const lot = { symbol: 'BHP.AX', currency: 'AUD', quantity: 100, averagePrice: 40, currentPrice: 41, marketValue: 4_100, priceBarDay: '2026-12-24', priceFinal: true };
  const sources = () => Array.from(document.querySelectorAll('[data-source-line]'), (line) => line.textContent);

  it('dates the total, and each index on its own day, under the reason', async () => {
    at.data = { mode: 'supabase', portfolio: [lot, { ...lot, symbol: 'ABC.AX', priceBarDay: null, priceSessionDate: '2026-12-24', priceSource: 'EODHD · ASX' }], signals: [] };
    at.why = {
      shares: { moved: 500, pct: 5, shares: [{ symbol: 'BHP.AX', change: 500, soldOn: null }] }, rest: 0,
      indexes: [{ name: 'ASX 200', pct: 4, day: '2026-12-24', open: false }, { name: 'S&P 500', pct: 6, day: '2026-12-23', open: false }],
    };
    render(await reasonOf(await Page()));
    expect(sources()).toEqual([
      "Share prices: Yahoo Finance and EODHD · ASX, Thursday's close",
      'Past closes: Yahoo Finance',
      "Indexes: Yahoo Finance, ASX 200 Thursday's close, S&P 500 Wednesday's close",
      'Index moves leave out dividends',
    ]);
  });

  it('names no source for what is not drawn', async () => {
    at.data = { mode: 'supabase', portfolio: [lot], signals: [] };
    render(await reasonOf(await Page()));
    expect(sources()).toEqual(["Share prices: Yahoo Finance, Thursday's close"]);
    cleanup();
    at.data = { mode: 'supabase', portfolio: [], signals: [] };
    render(await reasonOf(await Page()));
    expect(sources()).toEqual([]);
  });

  it('dates the total that says the goal is reached', async () => {
    at.data = { mode: 'supabase', portfolio: [lot], signals: [] };
    at.money = { baseCurrency: 'AUD', cashAvailable: 260_000 };
    render(await Page());
    expect(text()).toContain('at or past your goal of A$250,000');
    expect(text()).toContain("Share prices: Yahoo Finance, Thursday's close");
  });

  it('has two empty bars and the way back on the first day', async () => {
    at.money = { baseCurrency: 'AUD', cashAvailable: 82_000 };
    at.saved = { state: 'saved', goal: { ...goal, startDate: '2026-12-25' } };
    render(await Page());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Why you are ahead or behind');
    expect(text()).toContain('Your goal starts today');
    expect(text()).toContain('Nothing to compare yet');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/goal');
  });

  it.each([
    [{ state: 'none' }, 'supabase', 'Set a goal to see the road to it'],
    [{ state: 'signed_out' }, 'supabase', 'Sign in to set a goal'],
    [{ state: 'signed_out' }, 'solo', 'Solo keeps no goal.'],
    [{ state: 'saved', goal }, 'demo', 'Sign in to set a goal'],
  ])('is personal only: with %j in %s it says so', async (saved, mode, line) => {
    at.saved = saved;
    at.data = { mode, portfolio: [], signals: [] };
    render(await Page());
    expect(text()).toContain(line);
    expect(text()).not.toContain('A$');
  });

  it('gives no reason when their cash was not read, nothing is saved, or the goal is in another currency', async () => {
    at.money = null;
    render(await Page());
    expect(text()).toContain('your cash and currency');
    cleanup();
    at.money = { baseCurrency: 'AUD', cashAvailable: null };
    render(await Page());
    expect(text()).toContain('Nothing is saved in Lyra yet.');
    expect(screen.getByRole('link', { name: 'Open your holdings' }).getAttribute('href')).toBe('/holdings');
    cleanup();
    at.money = { baseCurrency: 'USD', cashAvailable: 10 };
    render(await Page());
    expect(text()).toContain('Your goal is in');
    expect(text()).toContain('So there is nothing to compare with your path.');
  });

  it('says the goal is reached, or has no path, with the way back', async () => {
    at.money = { baseCurrency: 'AUD', cashAvailable: 260_000 };
    render(await Page());
    expect(text()).toContain('at or past your goal of A$250,000');
    expect(screen.getByRole('link', { name: 'Back to your goal' }).getAttribute('href')).toBe('/goal');
    cleanup();
    at.money = { baseCurrency: 'AUD', cashAvailable: 87_100 };
    at.saved = { state: 'saved', goal: { ...goal, targetDate: null } };
    render(await Page());
    expect(text()).toContain('Your goal has no path to compare with yet.');
  });
});
