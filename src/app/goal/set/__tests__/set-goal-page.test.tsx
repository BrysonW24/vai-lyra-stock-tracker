/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ data: {} as Record<string, unknown>, saved: {} as Record<string, unknown>, money: null as unknown }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/goal/set' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => at.data }));
vi.mock('@/lib/market-context-live', () => ({ getFxRatesLive: async () => null }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => at.money }));
vi.mock('@/lib/goal-saved', () => ({ readSavedGoal: async () => at.saved }));
const { default: SetGoalPage } = await import('../page');

const goal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 500, additionDay: 24, currency: 'AUD' };
const text = () => document.body.textContent ?? '';
beforeEach(() => {
  at.data = { mode: 'supabase', portfolio: [] };
  at.saved = { state: 'saved', goal };
  at.money = { baseCurrency: 'AUD', cashAvailable: 91_400 };
});
afterEach(cleanup);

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
  it.each([
    [{ state: 'signed_out' }, 'supabase', 'Sign in to set a goal'],
    [{ state: 'saved', goal }, 'demo', 'Sign in to set a goal'],
  ])('with %j in %s shows no form and no goal', async (saved, mode, line) => {
    at.saved = saved;
    at.data = { mode, portfolio: [] };
    render(await SetGoalPage());
    expect(text()).toContain(line);
    expect(screen.queryByLabelText('Target')).toBeNull();
  });
  it.each([[null], [{ baseCurrency: null, cashAvailable: null }]])('with a saved goal and settings that were not read (%j), says so and asks for nothing', async (money) => {
    at.money = money;
    render(await SetGoalPage());
    expect(text()).toContain('could not load your cash and currency');
    expect(text()).not.toContain('Choose it first');
    expect(screen.queryByLabelText('Have now')).toBeNull();
  });
  it('says what the filled amount leaves out, until the reader types their own', async () => {
    at.data = { mode: 'supabase', portfolio: [{ symbol: 'BHP.AX', quantity: 10, averagePrice: 40, currency: 'AUD', currentPrice: Number.NaN, marketValue: Number.NaN }] };
    render(await SetGoalPage());
    expect(text()).toContain('Not in this total');
    fireEvent.change(screen.getByLabelText('Have now'), { target: { value: '95,000' } });
    expect(text()).not.toContain('Not in this total');
  });
  it('never opens an empty form over a goal it could not read', async () => {
    at.saved = { state: 'unread' };
    render(await SetGoalPage());
    expect(screen.queryByLabelText('Target')).toBeNull();
    expect(text()).toContain('your goal');
  });
  it('with no goal and a currency that could not be read, says so and never asks for one', async () => {
    at.saved = { state: 'none' };
    at.money = { unread: true };
    render(await SetGoalPage());
    expect(text()).toContain('could not load your cash and currency');
    expect(text()).not.toContain('Choose it first');
    expect(screen.queryByLabelText('Target')).toBeNull();
  });
});
