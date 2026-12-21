// @vitest-environment jsdom
/**
 * Home draws one gradient button (revision 3). On a reader's first day, with an account or without, the open setup row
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
import { gradientTaken, homeGradientHolder, isFirstDay } from '@/lib/home-gradient';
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

  it('asks the account when signed in, and the book in this browser when not', () => {
    const lookingAround = { ...firstDay, signedIn: false };
    expect(isFirstDay(firstDay, { holdings: 1, watch: 1 })).toBe(true);
    expect(isFirstDay(returning, { holdings: 0, watch: 0 })).toBe(false);
    expect(isFirstDay(lookingAround, { holdings: 0, watch: 0 })).toBe(true);
    expect(isFirstDay(lookingAround, { holdings: 1, watch: 0 })).toBe(false);
    expect(isFirstDay(lookingAround, { holdings: 0, watch: 1 })).toBe(false);
    // The server cannot see this browser's book.
    expect(isFirstDay(lookingAround)).toBe(false);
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

  it('opens for someone looking around with nothing added, and stays closed once this browser has a name', () => {
    const lookingAround = { ...firstDay, signedIn: false };
    const { container, unmount } = render(<SimpleSetup status={lookingAround} visitor />);
    expect(container.querySelector('details')?.open).toBe(true);
    const button = screen.getByRole('link', { name: 'Add what you own' });
    expect(isGradient(button)).toBe(true);
    expect(button.getAttribute('href')).toBe('/onboarding?beat=holdings&only=1');
    unmount();
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100 }]));
    const added = render(<SimpleSetup status={lookingAround} visitor />).container;
    expect(added.querySelector('details')?.open).toBe(false);
    expect([...added.querySelectorAll('a, button')].some(isGradient)).toBe(false);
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
  it("gives the guest's setup button priority over Save and keeps Ask a plain row", () => {
    const goal = computeGoalProgress({ equity: 51_610, investedBasis: 40_000, currency: 'USD', cashAvailable: 3_400, targetAmount: null });
    const home = (showSetup: boolean) => (
      <HomeGradientProvider taken={false}>
        {showSetup && <SimpleSetup status={{ ...firstDay, signedIn: false }} visitor />}
        <SimpleAsk />
        <SimpleGoal goal={goal} actions={[]} currency="USD" bookValue={48_210} cash={0} canSetTarget editing />
      </HomeGradientProvider>
    );
    const { container, rerender } = render(home(true));
    const gradients = () => [...container.querySelectorAll('a, button')].filter(isGradient);
    expect(gradients()).toEqual([screen.getByRole('link', { name: 'Add what you own' })]);
    expect(isGradient(screen.getByRole('button', { name: 'Ask Lyra' }))).toBe(false);
    expect(isGradient(screen.getByRole('button', { name: 'Save' }))).toBe(false);
    rerender(home(false));
    expect(gradients()).toEqual([screen.getByRole('button', { name: 'Save' })]);
  });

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
