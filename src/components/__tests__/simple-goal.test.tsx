// @vitest-environment jsdom
/** "Your goal and cash" on Home: the goal is set in the card, so it has no arrow; "/?goal=1" opens the editor. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeGoalProgress } from '@/lib/goal';
import { computePortfolioActions, type PortfolioAction } from '@/lib/portfolio-actions';
import { callsFrom } from '@/lib/calls/record';
import { demoDashboardData } from '@/lib/demo-data';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { DirectCallsProvider } from '@/components/DirectCalls';
import { SimpleGoal, goalFlags } from '@/components/simple/SimpleGoal';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refresh.mockReset();
});

const goal = (targetAmount: number | null, equity = 51_610) =>
  computeGoalProgress({ equity, investedBasis: 40_000, currency: 'USD', cashAvailable: 3_400, targetAmount });

const flag = (urgency: PortfolioAction['urgency'], title: string, href?: string, id = title): PortfolioAction => ({
  id,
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
    expect(screen.getByText('Towards US$100,000')).toBeTruthy();
    const bar = screen.getByRole('progressbar', { name: 'Towards your goal' });
    expect(bar.getAttribute('aria-valuenow')).toBe(String(goal(100_000).progressPct));
    expect((bar.firstElementChild as HTMLElement).className).toContain('bg-blue');
    expect(screen.getByText('US$48,210 in your book · US$3,400 cash free')).toBeTruthy();
    // No arrow: the only link-like thing in the card is the editor's button.
    expect(container.querySelectorAll('a')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Change goal' })).toBeTruthy();
    // The mark keeps a reader sent here by a link in place while the cards above load (HashLinkHistory).
    expect(container.querySelector('#goal[data-holds-place]')).not.toBeNull();
  });

  it('with no goal set, says so and offers to set one, with no bar', () => {
    render(<SimpleGoal goal={goal(null)} actions={[]} currency="USD" bookValue={48_210} cash={0} canSetTarget />);
    expect(screen.getByText('No goal set')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByText('US$48,210 in your book')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Set a goal' })).toBeTruthy();
  });


  it('ends on the one idea Home hands it, after everything else in the card', () => {
    render(<SimpleGoal goal={goal(null)} actions={[flag('urgent', 'Cut the loss on XYZ')]} currency="USD" bookValue={48_210} cash={0} canSetTarget next={<p data-next>One idea</p>} />);
    const card = document.getElementById('goal')!;
    const next = card.querySelector('[data-next]')!;
    expect(next.textContent).toBe('One idea');
    const flagText = screen.getByText('Flagged on your book');
    expect(flagText.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    render(<SimpleGoal goal={goal(null)} actions={[]} currency="USD" bookValue={48_210} cash={0} canSetTarget />);
    expect(document.querySelector('[data-next]')).toBeNull();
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

  it('signed out with nothing saved, is the header alone', () => {
    const { container } = render(<SimpleGoal goal={goal(null, 0)} actions={[]} currency="USD" bookValue={0} cash={0} noTarget="signed-out" isEmptyState />);
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/auth/login']);
    expect(container.textContent).not.toContain('No holdings or cash saved yet.');
    expect(container.textContent).not.toMatch(/\$/);
    expect(container.querySelector('#goal[data-holds-place]')).not.toBeNull();
  });

  it('with nothing saved, says so and points to guided setup', () => {
    render(<SimpleGoal goal={goal(null, 0)} actions={[]} currency="USD" bookValue={0} cash={0} canSetTarget isEmptyState />);
    expect(screen.getByText('No holdings or cash saved yet.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add holdings and cash' }).getAttribute('href')).toBe('/onboarding?replay=1');
  });

  it('lists exit, urgent and opportunity flags in that order, and leaves the notes and the all-clear out', () => {
    const actions = [
      // In the engine's own order (priority); the card keeps it within each group.
      flag('exit', 'NVDA: the setup has broken', '/tickers/NVDA'),
      flag('opportunity', 'AMD has run past your gain mark', '/tickers/AMD'),
      flag('info', 'Cash is free to use', undefined, 'deploy-cash'),
      flag('urgent', 'TSLA is -11%, past the -8% loss line'),
      flag('info', 'Behind pace', undefined, 'goal-pace'),
    ];
    render(<SimpleGoal goal={goal(100_000)} actions={actions} currency="USD" bookValue={48_210} cash={0} canSetTarget />);
    expect(screen.getByText('Flagged on your book')).toBeTruthy();
    const rows = screen.getAllByRole('listitem').map((row) => row.querySelector('span')?.textContent);
    expect(rows).toEqual(['NVDA: the setup has broken', 'TSLA is -11%, past the -8% loss line', 'AMD has run past your gain mark']);
    expect(screen.getByRole('link', { name: /NVDA: the setup has broken/ }).getAttribute('href')).toBe('/tickers/NVDA');
    expect(screen.queryByText('Cash is free to use')).toBeNull();
    expect(screen.queryByText('Behind pace')).toBeNull();
    expect(screen.queryByRole('button', { name: /more/ })).toBeNull();
  });

  it('never folds an exit or urgent flag, and folds the opportunity rows past three under "N more", opened in place', () => {
    const actions = [
      flag('urgent', 'A past its loss line'),
      flag('urgent', 'B past its loss line'),
      flag('opportunity', 'C setup open'),
      flag('opportunity', 'D past the gain mark'),
      flag('opportunity', 'E extended'),
      flag('exit', 'F setup broken'),
    ];
    expect(goalFlags(actions).shown.map((a) => a.title)).toEqual(['A past its loss line', 'B past its loss line', 'F setup broken']);
    expect(goalFlags(actions).folded).toHaveLength(3);
    render(<SimpleGoal goal={goal(100_000)} actions={actions.slice(0, 5)} currency="USD" bookValue={48_210} cash={0} canSetTarget />);
    expect(screen.getByText('C setup open')).toBeTruthy();
    const more = screen.getByRole('button', { name: '2 more' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByText('E extended').closest('ul')?.hidden).toBe(true);
    fireEvent.click(more);
    expect(screen.getByText('E extended').closest('ul')?.hidden).toBe(false);
    expect(screen.getByRole('button', { name: 'Show fewer' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps "Nothing flagged yet" in sight: the weights and loss lines were not checked', () => {
    const unchecked = flag('info', 'Nothing flagged yet', '/portfolio', 'splits-unchecked');
    render(<SimpleGoal goal={goal(100_000)} actions={[unchecked]} currency="USD" bookValue={48_210} cash={0} canSetTarget />);
    expect(screen.getByRole('link', { name: /Nothing flagged yet/ }).getAttribute('href')).toBe('/portfolio');
  });

  it('with nothing flagged, draws no flag list at all', () => {
    const clear = flag('info', 'All clear', undefined, 'all-clear');
    render(<SimpleGoal goal={goal(100_000)} actions={[clear]} currency="USD" bookValue={48_210} cash={0} canSetTarget />);
    expect(screen.queryByText('Flagged on your book')).toBeNull();
    expect(screen.queryByText('All clear')).toBeNull();
  });

  it('says the return against the money put in, the no-cost words, and the pace one sentence to a line', () => {
    const { container } = render(<SimpleGoal goal={goal(100_000)} actions={[]} currency="USD" bookValue={48_210} cash={3_400} canSetTarget />);
    expect(screen.getByText(goal(100_000).returnLine)).toBeTruthy();
    const lines = [...container.querySelectorAll('p')].map((p) => p.textContent ?? '');
    expect(lines.some((line) => line.endsWith('to go.'))).toBe(true);
    expect(lines.some((line) => line.startsWith('Set a monthly top-up'))).toBe(true);
    cleanup();
    const noCost = computeGoalProgress({ equity: 5_000, investedBasis: 0, uncostedValue: 5_000, noReturn: 'No cost saved', currency: 'USD', targetAmount: null });
    render(<SimpleGoal goal={noCost} actions={[]} currency="USD" bookValue={5_000} cash={0} noTarget="solo" />);
    expect(screen.getByText('No cost saved, so no gain to show.')).toBeTruthy();
    expect(screen.queryByText(/to go/)).toBeNull();
  });

  it('on Solo with no goal, shows the book and its flags, and no bar or editor', () => {
    render(<SimpleGoal goal={goal(null)} actions={[flag('urgent', 'NVDA is 35% of your book')]} currency="USD" bookValue={7_010} cash={0} noTarget="solo" />);
    expect(screen.getByText('No goal set')).toBeTruthy();
    expect(screen.getByText('US$7,010 in your book')).toBeTruthy();
    expect(screen.getByText('NVDA is 35% of your book')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it("shows every flag the owner's direct calls are recorded from, the opportunity one included", () => {
    // A name past its gain mark, read the way page.tsx reads the book, in the direct form.
    const base = demoDashboardData.portfolio[0];
    const holdings = [{ ...base, riskState: 'normal' as typeof base.riskState, splitCheck: undefined, unrealisedPnlPercent: 60 }];
    const actions = computePortfolioActions({ holdings, cashAvailable: 0, equity: 10_000, direct: true });
    expect(actions.some((action) => action.urgency === 'opportunity')).toBe(true);
    const recorded = callsFrom(actions, holdings);
    expect(recorded.length).toBeGreaterThan(0);
    render(<SimpleGoal goal={goal(100_000)} actions={actions} currency="USD" bookValue={10_000} cash={0} canSetTarget />);
    const rows = screen.getAllByRole('listitem').map((row) => row.textContent ?? '');
    for (const call of recorded) expect(rows.some((row) => row.includes(call.symbol))).toBe(true);
  });

  describe('a holding past the size limit', () => {
    const base = demoDashboardData.portfolio[0];
    const holdings = [45, 55].map((portfolioWeight, at) => ({ ...base, symbol: ['AAA', 'BBB'][at]!, riskState: 'normal' as typeof base.riskState, splitCheck: undefined, unrealisedPnlPercent: 1, portfolioWeight }));
    const card = (direct: boolean) => {
      const actions = computePortfolioActions({ holdings, cashAvailable: 0, equity: 10_000, direct });
      expect(actions.map((action) => action.kind)).toContain('trim_concentration');
      return render(
        <DirectCallsProvider value={direct}>
          <SimpleGoal goal={goal(100_000)} actions={actions} currency="USD" bookValue={10_000} cash={0} canSetTarget />
        </DirectCallsProvider>,
      ).container.textContent;
    };

    it('is left to its own card, so nobody is held here to a limit they did not set', () => {
      expect(card(false)).not.toMatch(/AAA|BBB|Flagged on your book/);
    });

    it('keeps its line on the founder\'s own account', () => {
      expect(card(true)).toMatch(/BBB is 55% of your book - concentrated.*trimming back spreads the risk/);
    });
  });

  it('with four flags, shows the urgent ones and folds only the extra opportunity row', () => {
    const actions = [flag('exit', 'W setup broken'), flag('urgent', 'X past its loss line'), flag('opportunity', 'Y past the gain mark'), flag('opportunity', 'Z extended')];
    render(<SimpleGoal goal={goal(100_000)} actions={actions} currency="USD" bookValue={48_210} cash={0} canSetTarget />);
    for (const title of ['W setup broken', 'X past its loss line', 'Y past the gain mark']) expect(screen.getByText(title).closest('ul')?.hidden).toBe(false);
    expect(screen.getByText('Z extended').closest('ul')?.hidden).toBe(true);
    expect(screen.getByRole('button', { name: '1 more' })).toBeTruthy();
  });

  it('a goal saved in the account currency, with the book in another, is never read as no goal', () => {
    // page.tsx passes no target when the book is not in the account currency: the milestone ladder applies.
    const { container } = render(
      <SimpleGoal goal={goal(null)} actions={[]} currency="USD" bookValue={48_210} cash={0} currentTarget={150_000} goalCurrency="AUD" canSetTarget />,
    );
    expect(screen.queryByText('No goal set')).toBeNull();
    expect(screen.getByText('Goal set in AUD')).toBeTruthy();
    const note = container.querySelector('[data-goal-elsewhere]') as HTMLElement;
    expect([...note.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
      "Your goal is in AUD, your account's currency.",
      'Your book is shown in USD, so no progress is drawn.',
    ]);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByRole('button', { name: 'Change goal' })).toBeTruthy();
  });

  it('a goal already reached says so, and a goal with no currency set says progress waits for it', () => {
    render(<SimpleGoal goal={goal(40_000)} actions={[]} currency="USD" bookValue={48_210} cash={3_400} currentTarget={40_000} goalCurrency="USD" canSetTarget />);
    expect(screen.getByText('Goal of US$40,000 reached')).toBeTruthy();
    expect(screen.queryByText('No goal set')).toBeNull();
    cleanup();
    render(<SimpleGoal goal={goal(null)} actions={[]} currency="USD" bookValue={48_210} cash={0} currentTarget={150_000} goalCurrency={null} canSetTarget />);
    expect(screen.getByText('Goal saved')).toBeTruthy();
    expect(screen.getByText('Progress shows once your currency is set.')).toBeTruthy();
    expect(screen.queryByText(/reached/)).toBeNull();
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
