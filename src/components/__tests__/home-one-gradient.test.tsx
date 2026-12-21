// @vitest-environment jsdom
/**
 * Home draws one gradient button (revision 3). On a new account's first day the open setup row
 * holds it ("Add what you own") and Connect Telegram turns quiet beside it; otherwise Connect holds
 * it, and the goal editor turns quiet beside either. With neither, an open goal editor's Save holds
 * it. "Ask Lyra" is a row that opens Ask and never holds it, so Home never shows two.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { HomeGradientProvider, useGradientTaken } from '@/components/GradientTaken';
import { SimpleAsk } from '@/components/simple/SimpleAsk';
import { SimpleGoal } from '@/components/simple/SimpleGoal';
import { SimpleSetup } from '@/components/simple/SimpleSetup';
import { computeGoalProgress } from '@/lib/goal';
import { gradientTaken, homeGradientHolder } from '@/lib/home-gradient';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

const GRADIENT = 'bg-[image:var(--lyra-brand-gradient)]';
const isGradient = (element: Element | null | undefined) => (element?.className ?? '').split(/\s+/).includes(GRADIENT);

const firstDay = { signedIn: true, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false };
const returning = { ...firstDay, hasPortfolio: true };

beforeEach(() => {
  installMemoryStorage();
  window.localStorage.setItem('lyra.onboarding.summary', JSON.stringify({ onboarded: true, tradedBefore: 'yes' }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('which part of Home holds the gradient', () => {
  it('is the setup row on a first day, Connect Telegram while it is offered, and nothing otherwise', () => {
    expect(homeGradientHolder(firstDay, true)).toBe('setup');
    expect(homeGradientHolder(firstDay, false)).toBe('setup');
    expect(homeGradientHolder(returning, true)).toBe('telegram');
    expect(homeGradientHolder(returning, false)).toBeNull();
    expect(homeGradientHolder({ ...firstDay, signedIn: false }, false)).toBeNull();
  });

  it('counts a widget only while the reader has it on, and the setup row always', () => {
    expect(gradientTaken('setup', [])).toBe(true);
    expect(gradientTaken('telegram', ['book', 'telegram'])).toBe(true);
    expect(gradientTaken('telegram', ['book'])).toBe(false);
    expect(gradientTaken(null, ['telegram'])).toBe(false);
    expect(gradientTaken(undefined, ['telegram'])).toBe(false);
  });
});

describe('the setup row on a first day', () => {
  it('ends in its next step as the gradient button, as the First day frame draws it', () => {
    render(<SimpleSetup status={firstDay} />);
    const button = screen.getByRole('link', { name: 'Add what you own' });
    expect(isGradient(button)).toBe(true);
    expect(button.getAttribute('href')).toBe('/onboarding?beat=holdings&only=1');
    // The step row itself, named with what it unlocks, stays a plain row.
    const row = screen.getByRole('link', { name: /^Add what you own\s*The AI reads your actual positions/ });
    expect(isGradient(row)).toBe(false);
  });

  it('has no gradient for a returning reader, whose row is closed and whose steps are plain rows', () => {
    const { container } = render(<SimpleSetup status={returning} />);
    expect([...container.querySelectorAll('a, button')].some(isGradient)).toBe(false);
  });
});

function Probe() {
  return <p>{useGradientTaken() ? 'taken' : 'free'}</p>;
}

describe('Home passes the holder to the widgets', () => {
  it('tells a widget the gradient is taken while Connect is on Home', () => {
    render(<CommandLayout sections={[{ id: 'telegram', node: <p>Connect</p> }, { id: 'ai-offer', node: <Probe /> }]} gradientHolder="telegram" />);
    fireEvent.click(screen.getByText('Customise'));
    fireEvent.click(document.querySelector('[role="dialog"] button[aria-label="Add Ask Lyra"]') as HTMLButtonElement);
    expect(screen.getByText('taken')).toBeTruthy();
  });

  it('frees it once the reader takes the Telegram widget off', () => {
    render(<CommandLayout sections={[{ id: 'telegram', node: <p>Connect</p> }, { id: 'ai-offer', node: <Probe /> }]} gradientHolder="telegram" />);
    fireEvent.click(screen.getByText('Customise'));
    fireEvent.click(document.querySelector('[role="dialog"] button[aria-label="Add Ask Lyra"]') as HTMLButtonElement);
    fireEvent.click(document.querySelector('[role="dialog"] button[aria-label="Remove Lyra on Telegram"]') as HTMLButtonElement);
    expect(screen.getByText('free')).toBeTruthy();
  });
});

describe('the widgets that turn quiet', () => {
  it("the goal editor's Save is quiet beside the gradient, and keeps it alone", () => {
    const goal = computeGoalProgress({ equity: 51_610, investedBasis: 40_000, currency: 'USD', cashAvailable: 3_400, targetAmount: null });
    const card = <SimpleGoal goal={goal} actions={[]} currency="USD" bookValue={48_210} cash={0} canSetTarget editing />;
    const { unmount } = render(<HomeGradientProvider taken>{card}</HomeGradientProvider>);
    expect(isGradient(screen.getByRole('button', { name: 'Save' }))).toBe(false);
    unmount();
    render(card);
    expect(isGradient(screen.getByRole('button', { name: 'Save' }))).toBe(true);
  });

  it('with nothing above holding it, an open goal editor holds it alone, beside Ask Lyra', () => {
    const goal = computeGoalProgress({ equity: 51_610, investedBasis: 40_000, currency: 'USD', cashAvailable: 3_400, targetAmount: null });
    const { container } = render(
      <HomeGradientProvider taken={false}>
        <SimpleAsk />
        <SimpleGoal goal={goal} actions={[]} currency="USD" bookValue={48_210} cash={0} canSetTarget editing />
      </HomeGradientProvider>,
    );
    const gradients = () => [...container.querySelectorAll('a, button')].filter(isGradient).map((element) => element.textContent);
    expect(gradients()).toEqual(['Save']);
    expect(screen.getByRole('button', { name: 'Ask Lyra' })).toBeTruthy();
    // Cancel closes the editor, and nothing on Home takes the gradient in its place.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(gradients()).toEqual([]);
  });
});
