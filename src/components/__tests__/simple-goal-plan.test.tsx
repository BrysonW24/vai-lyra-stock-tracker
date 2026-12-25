/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeGoalProgress } from '@/lib/goal';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));
const { SimpleGoal } = await import('@/components/simple/SimpleGoal');
type Plan = NonNullable<Parameters<typeof SimpleGoal>[0]['plan']>;

const card = (plan: Plan | undefined, targetAmount: number | null = 250_000) =>
  render(<SimpleGoal goal={computeGoalProgress({ equity: 91_400, investedBasis: 80_000, currency: 'AUD', targetAmount })} actions={[]} currency="AUD" bookValue={91_400} cash={0} accountCurrency="AUD" goalCurrency="AUD" currentTarget={targetAmount} canSetTarget plan={plan} />);
const saved: Plan = { state: 'saved', rate: null, standing: ['You have A$91,400.', 'The path says A$88,000 by now: A$3,400 ahead.'] };
const text = () => document.body.textContent ?? '';
afterEach(cleanup);

describe('the goal card with a plan', () => {
  it('says where they stand on the path, and changes the goal on its own page', () => {
    card(saved);
    expect(text()).toContain('A$3,400 ahead');
    expect(screen.getByRole('link', { name: 'Change goal' }).getAttribute('href')).toBe('/goal/set');
    cleanup();
    card({ ...saved, standing: [], noDate: true });
    expect(screen.getByRole('link', { name: 'Add a date to see the growth it needs' }).getAttribute('href')).toBe('/goal/set');
  });
  it('names a goal that is a rate', () => {
    card({ ...saved, rate: '8% a year' }, null);
    expect(text()).toContain('Towards 8% a year');
    expect(text()).not.toContain('No goal set');
  });
  it('asks for a goal when there is none, and for a date when there is only a figure', () => {
    card({ state: 'none' }, null);
    expect(text()).toContain('Set a goal to see the growth it needs');
    expect(screen.getByRole('link', { name: 'Set a goal' }).getAttribute('href')).toBe('/goal/set');
    cleanup();
    card({ state: 'none' });
    expect(screen.getByRole('link', { name: 'Add a date to see the growth it needs' }).getAttribute('href')).toBe('/goal/set');
  });
  it('never says there is no goal when one is saved and its figure could not be read', () => {
    card({ ...saved, standing: [] }, null);
    expect(text()).toContain('Goal saved');
    expect(text()).not.toContain('No goal set');
  });
  it('is as it was when the plan could not be read', () => {
    card(undefined);
    expect(screen.getByRole('button', { name: 'Change goal' })).toBeTruthy();
  });
});
