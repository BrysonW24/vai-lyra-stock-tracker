/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ data: {} as Record<string, unknown>, saved: {} as Record<string, unknown>, money: null as unknown }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/goal' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => at.data }));
vi.mock('@/lib/market-context-live', () => ({ getFxRatesLive: async () => null }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => at.money }));
vi.mock('@/lib/goal-saved', () => ({ readSavedGoal: async () => at.saved }));
vi.mock('@/lib/goal-road-read', () => ({ readGoalRoad: async () => null }));
const { default: GoalPage } = await import('../page');
const { default: SetGoalPage } = await import('../set/page');

const goal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 500, additionDay: 24, currency: 'AUD' };
const text = () => document.body.textContent ?? '';
beforeEach(() => {
  at.data = { mode: 'supabase', portfolio: [] };
  at.saved = { state: 'saved', goal };
  at.money = { baseCurrency: 'AUD', cashAvailable: 91_400 };
});
afterEach(cleanup);

describe('/goal', () => {
  it("names the goal over what they have now, or over the amount they gave when nothing is saved", async () => {
    render(await GoalPage({}));
    expect(text()).toContain('A$250,000 by Jun 2034 · A$91,400 now');
    expect(screen.getByRole('link', { name: 'Change your goal' }).getAttribute('href')).toBe('/goal/set');
    cleanup();
    at.money = { baseCurrency: 'AUD', cashAvailable: null };
    render(await GoalPage({}));
    expect(text()).toContain('A$82,000 when you set it');
  });
  it('draws no road from a book in another currency, and says why', async () => {
    at.money = { baseCurrency: 'USD', cashAvailable: 10 };
    render(await GoalPage({}));
    expect(text()).toContain('so no road is drawn');
  });
  it.each([
    [{ state: 'none' }, 'supabase', 'Set a goal to see the road to it'],
    [{ state: 'signed_out' }, 'supabase', 'Sign in to set a goal'],
    [{ state: 'signed_out' }, 'solo', 'Solo keeps no goal.'],
    [{ state: 'saved', goal }, 'demo', 'Sign in to set a goal'],
  ])('with %j in %s says so', async (saved, mode, line) => {
    at.saved = saved;
    at.data = { mode, portfolio: [] };
    render(await GoalPage({}));
    expect(text()).toContain(line);
    expect(text()).not.toContain('250,000');
  });
  it('never says there is no goal when it could not be read', async () => {
    at.saved = { state: 'unread' };
    render(await GoalPage({}));
    expect(text()).not.toContain('Set a goal');
    expect(text()).toContain('your goal');
  });
});

describe('/goal/set', () => {
  it('opens on the saved goal with what they have now', async () => {
    render(await SetGoalPage());
    expect((screen.getByLabelText('Target') as HTMLInputElement).value).toBe('A$250,000');
    expect((screen.getByLabelText('Have now') as HTMLInputElement).value).toBe('A$91,400');
    expect(screen.getByRole('button', { name: 'Clear goal' })).toBeTruthy();
  });
  it('asks for a currency first, and for an account', async () => {
    at.saved = { state: 'none' };
    at.money = { baseCurrency: null };
    render(await SetGoalPage());
    expect(screen.queryByLabelText('Target')).toBeNull();
    expect(text()).toContain('Choose it first, so your goal has one.');
    cleanup();
    at.data = { mode: 'solo', portfolio: [] };
    render(await SetGoalPage());
    expect(text()).toContain('Solo keeps no goal.');
  });
});
