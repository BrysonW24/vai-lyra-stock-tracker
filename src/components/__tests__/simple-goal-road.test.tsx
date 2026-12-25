/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeGoalProgress } from '@/lib/goal';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));
vi.mock('@/components/goal/HomeRoad', () => ({ HomeRoad: ({ amountNow, currency }: { amountNow: number; currency: string }) => <p>road from {amountNow} {currency}</p> }));
const { SimpleGoal } = await import('@/components/simple/SimpleGoal');
type Plan = NonNullable<Parameters<typeof SimpleGoal>[0]['plan']>;

const card = (plan: Plan | undefined, targetAmount: number | null = 250_000) =>
  render(<SimpleGoal goal={computeGoalProgress({ equity: 91_400, investedBasis: 80_000, currency: 'AUD', targetAmount })} actions={[]} currency="AUD" bookValue={91_400} cash={0} accountCurrency="AUD" goalCurrency="AUD" currentTarget={targetAmount} canSetTarget plan={plan} />);
const saved: Plan = { state: 'saved', road: { year: '2034', amountNow: 91_400, currency: 'AUD', note: 'Not in this total: 1 holding not priced: CBA.AX' }, rate: null, standing: ['You have A$91,400.', 'The path says A$88,000 by now: A$3,400 ahead.'] };
const text = () => document.body.textContent ?? '';
afterEach(cleanup);

describe('the goal card with a plan', () => {
  it('opens on So far, with where they stand on the path, and switches to the road', () => {
    card(saved);
    expect(text()).toContain('A$3,400 ahead');
    expect(text()).not.toContain('road from');
    fireEvent.click(screen.getByRole('radio', { name: 'To 2034' }));
    expect(text()).toContain('road from 91400 AUD');
    expect(document.querySelector('[data-road-note]')?.textContent).toBe('Not in this total: 1 holding not priced: CBA.AX');
    expect(screen.getByRole('link', { name: 'Open your goal' }).getAttribute('href')).toBe('/goal');
    expect(screen.getByRole('link', { name: 'Change goal' }).getAttribute('href')).toBe('/goal/set');
  });
  it('has no switch without a date', () => {
    card({ ...saved, road: null });
    expect(screen.queryByRole('radiogroup')).toBeNull();
    cleanup();
    card({ ...saved, road: null, noDate: true });
    expect(screen.getByRole('link', { name: 'Add a date to see the road to it' }).getAttribute('href')).toBe('/goal/set');
  });
  it('names a goal that is a rate', () => {
    card({ ...saved, rate: '8% a year' }, null);
    expect(text()).toContain('Towards 8% a year');
    expect(text()).not.toContain('No goal set');
  });
  it('asks for a goal when there is none, and for a date when there is only a figure', () => {
    card({ state: 'none' }, null);
    expect(text()).toContain('Set a goal to see the road to it');
    expect(screen.getByRole('link', { name: 'Set a goal' }).getAttribute('href')).toBe('/goal/set');
    cleanup();
    card({ state: 'none' });
    expect(screen.getByRole('link', { name: 'Add a date to see the road to it' }).getAttribute('href')).toBe('/goal/set');
  });
  it('is as it was when the plan could not be read', () => {
    card(undefined);
    expect(screen.getByRole('button', { name: 'Change goal' })).toBeTruthy();
  });
});
