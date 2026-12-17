// @vitest-environment jsdom
/** "Your goal and cash" on Home: the goal is set in the card, so it has no arrow; "/?goal=1" opens the editor. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeGoalProgress } from '@/lib/goal';
import type { PortfolioAction } from '@/lib/portfolio-actions';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { SimpleGoal, flagsInSight } from '@/components/simple/SimpleGoal';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refresh.mockReset();
});

const goal = (targetAmount: number | null, equity = 51_610) =>
  computeGoalProgress({ equity, investedBasis: 40_000, currency: 'USD', cashAvailable: 3_400, targetAmount });

const flag = (urgency: PortfolioAction['urgency'], title: string, href?: string): PortfolioAction => ({
  id: title,
  kind: 'cut_loss',
  urgency,
  priority: 1,
  title,
  detail: `Why ${title}.`,
  href,
});

describe('Your goal and cash', () => {
  it('says how far towards the goal, the book and the cash free, on a blue bar, with no arrow', () => {
    const { container } = render(
      <SimpleGoal goal={goal(100_000)} actions={[]} currency="USD" bookValue={48_210} cash={3_400} currentTarget={100_000} canSetTarget />,
    );
    expect(screen.getByRole('heading', { name: 'Your goal and cash' })).toBeTruthy();
    expect(screen.getByText('Towards $100,000')).toBeTruthy();
    const bar = screen.getByRole('progressbar', { name: 'Towards your goal' });
    expect(bar.getAttribute('aria-valuenow')).toBe(String(goal(100_000).progressPct));
    expect((bar.firstElementChild as HTMLElement).className).toContain('bg-blue');
    expect(screen.getByText('$48,210 in your book · $3,400 cash free')).toBeTruthy();
    // No arrow: the only link-like thing in the card is the editor's button.
    expect(container.querySelectorAll('a')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Change goal' })).toBeTruthy();
    expect(container.querySelector('#goal')).not.toBeNull();
  });

  it('with no goal set, says so and offers to set one, with no bar', () => {
    render(<SimpleGoal goal={goal(null)} actions={[]} currency="USD" bookValue={48_210} cash={0} canSetTarget />);
    expect(screen.getByText('No goal set')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByText('$48,210 in your book')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Set a goal' })).toBeTruthy();
  });

  it('opened by /?goal=1, starts with the editor open, and saves the same way as before', async () => {
    const fetchMock = vi.fn(async () => ({ json: async () => ({ ok: true }) }));
    vi.stubGlobal('fetch', fetchMock);
    render(<SimpleGoal goal={goal(null)} actions={[]} currency="USD" bookValue={48_210} cash={0} canSetTarget editing />);
    const field = screen.getByRole('textbox', { name: 'Your goal amount' });
    fireEvent.change(field, { target: { value: '75000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith('/api/account/goal', expect.objectContaining({ method: 'POST', body: JSON.stringify({ targetAmount: 75000 }) }));
    expect(screen.queryByRole('textbox', { name: 'Your goal amount' })).toBeNull();
  });

  it('says what is wrong with a goal it cannot read, and sends nothing', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<SimpleGoal goal={goal(null)} actions={[]} currency="USD" bookValue={0} cash={0} canSetTarget editing />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Your goal amount' }), { target: { value: 'lots' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert').textContent).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('signed out, offers sign in; on Solo, says Solo keeps no goal; neither shows an editor', () => {
    render(<SimpleGoal goal={goal(null)} actions={[]} currency="USD" bookValue={100} cash={0} noTarget="signed-out" editing />);
    expect(screen.getByRole('link', { name: 'Sign in to set a goal' }).getAttribute('href')).toBe('/auth/login');
    expect(screen.queryByRole('textbox')).toBeNull();
    cleanup();
    render(<SimpleGoal goal={goal(null)} actions={[]} currency="USD" bookValue={100} cash={0} noTarget="solo" editing />);
    expect(screen.getByText('Solo keeps no goal.')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('with nothing saved, says so and points to guided setup', () => {
    render(<SimpleGoal goal={goal(null, 0)} actions={[]} currency="USD" bookValue={0} cash={0} canSetTarget isEmptyState />);
    expect(screen.getByText('Nothing saved yet.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add holdings and cash' }).getAttribute('href')).toBe('/onboarding?replay=1');
  });

  it('keeps a broken setup and a holding past its loss line in sight, and leaves the notes out', () => {
    const actions = [
      flag('exit', 'NVDA: the setup has broken', '/tickers/NVDA'),
      flag('urgent', 'TSLA is -11%, past the -8% loss line'),
      flag('opportunity', 'Cash is free to use'),
      flag('info', 'Nothing else flagged'),
    ];
    expect(flagsInSight(actions).map((a) => a.urgency)).toEqual(['exit', 'urgent']);
    render(<SimpleGoal goal={goal(100_000)} actions={actions} currency="USD" bookValue={48_210} cash={0} canSetTarget />);
    expect(screen.getByText('Flagged on your book')).toBeTruthy();
    expect(screen.getByRole('link', { name: /NVDA: the setup has broken/ }).getAttribute('href')).toBe('/tickers/NVDA');
    expect(screen.getByText('TSLA is -11%, past the -8% loss line')).toBeTruthy();
    expect(screen.queryByText('Cash is free to use')).toBeNull();
    expect(screen.queryByText('Nothing else flagged')).toBeNull();
  });

  it('names the currency of a book held in another currency than the account, and says it is not converted', () => {
    const { container } = render(
      <SimpleGoal goal={goal(100_000)} actions={[]} currency="USD" bookValue={48_210} cash={0} accountCurrency="AUD" noTarget="solo" />,
    );
    expect(screen.getByText('Towards US$100,000.00')).toBeTruthy();
    const note = container.querySelector('[data-currency-note]') as HTMLElement;
    expect(within(note).getByText(/Your account currency is AUD; this total is not converted\./)).toBeTruthy();
  });

  it('keeps what the totals leave out in sight', () => {
    render(<SimpleGoal goal={goal(100_000)} actions={[]} currency="USD" bookValue={48_210} cash={0} totalsNote="Not in this total: A$5,633.00 in AUD" canSetTarget />);
    expect(screen.getByText('Not in this total: A$5,633.00 in AUD')).toBeTruthy();
  });
});
