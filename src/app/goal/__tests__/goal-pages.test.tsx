/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { isValidElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ data: {} as Record<string, unknown>, saved: {} as Record<string, unknown>, money: null as unknown, months: null as unknown, madeUp: vi.fn(), messages: false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/goal' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => at.data }));
vi.mock('@/lib/market-context-live', () => ({ getFxRatesLive: async () => null }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => at.money }));
vi.mock('@/lib/goal-saved', () => ({ readSavedGoal: async () => at.saved }));
vi.mock('@/lib/goal-road-read', () => ({ readGoalRoad: async () => ({}), readMadeUp: at.madeUp }));
// Their months as kept; null is a read that failed, as it is without a session.
vi.mock('@/lib/goal-months-read', () => ({ readGoalMonths: async () => at.months }));
vi.mock('@/components/goal/MadeUpPage', () => ({ MadeUpPage: ({ names }: { names: number }) => <p>made up beside {names} names</p> }));
// Whether goal messages go to this account and one is kept, which has its own tests.
vi.mock('@/lib/goal-messages/open', () => ({ hasGoalMessages: async () => at.messages }));
vi.mock('@/components/goal/RoadPage', () => ({ RoadPage: ({ names }: { names: number }) => <p>road over {names} names</p> }));
import { demoDashboardData } from '@/lib/demo-data';
const { default: GoalPage } = await import('../page');
/** The road is an async part of the page: found and awaited, since this renderer can't. */
async function RoadOf(node: ReactNode): Promise<ReactNode> {
  const all: unknown[] = [node];
  for (const next of all) {
    if (Array.isArray(next)) all.push(...next);
    else if (isValidElement<Record<string, unknown>>(next)) {
      if (typeof next.type === 'function' && ['Road', 'MadeUp'].includes(next.type.name)) return (next.type as (props: object) => Promise<ReactNode>)(next.props);
      all.push(next.props.children, next.props.fallback);
    }
  }
  throw new Error('no road on the page');
}
const { default: SetGoalPage } = await import('../set/page');

const goal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 500, additionDay: 24, currency: 'AUD' };
const text = () => document.body.textContent ?? '';
beforeEach(() => {
  at.data = { mode: 'supabase', portfolio: [] };
  at.saved = { state: 'saved', goal };
  at.money = { baseCurrency: 'AUD', cashAvailable: 91_400 };
  at.months = null;
  at.messages = false;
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
  it.each([[null], [{ baseCurrency: null, cashAvailable: 91_400 }]])('with settings that were not read (%j), says so and draws no road', async (money) => {
    at.money = money;
    render(await GoalPage({}));
    expect(text()).toContain('your cash and currency');
    expect(text()).not.toMatch(/A\$|road over|when you set it/);
  });
  it('draws no road when no holding has a price, and opens the holdings', async () => {
    at.data = { mode: 'supabase', portfolio: [{ ...demoDashboardData.portfolio[0]!, symbol: 'BHP.AX', currency: 'AUD', currentPrice: Number.NaN, marketValue: Number.NaN }] };
    render(await GoalPage({}));
    expect(text()).toContain('None of your holdings could be added up yet.');
    expect(text()).toContain('Left out: 1 holding not priced: BHP.AX');
    expect(text()).not.toMatch(/Not in this total|road over|91,400/);
    expect(screen.getByRole('link', { name: 'Open your holdings' }).getAttribute('href')).toBe('/holdings');
  });
  it('shows the way to the goal messages only to an account they go to', async () => {
    const way = () => screen.queryAllByRole('link').filter((link) => link.getAttribute('href') === '/goal/message');
    render(await GoalPage({}));
    expect(way()).toHaveLength(0);
    cleanup();
    at.messages = true;
    render(await GoalPage({}));
    expect(way()).toHaveLength(1);
    cleanup();
    at.data = { ...at.data, lookAround: true };
    render(await GoalPage({}));
    expect(way()).toHaveLength(0);
  });
  it('counts a name bought twice once', async () => {
    const lot = { ...demoDashboardData.portfolio[0]!, symbol: 'BHP.AX', currency: 'AUD' };
    at.data = { mode: 'supabase', portfolio: [lot, lot, { ...lot, symbol: 'CBA.AX' }] };
    render(await RoadOf(await GoalPage({})));
    expect(text()).toContain('road over 2 names');
  });
  it('says where the prices behind what they have now are from, and which close, and nothing where no price is in it', async () => {
    const lot = { ...demoDashboardData.portfolio[0]!, symbol: 'BHP.AX', currency: 'AUD', marketValue: 4_000, priceBarDay: '2026-12-11', priceFinal: true, priceSessionDate: undefined, priceSource: undefined };
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T03:00:00Z') });
    try {
      at.data = { mode: 'supabase', portfolio: [lot] };
      render(await GoalPage({}));
      expect(text()).toContain('A$95,400 now');
      expect(text()).toContain("Share prices: Yahoo Finance, Fri 11 Dec's close");
      cleanup();
      at.data = { mode: 'supabase', portfolio: [] };
      render(await GoalPage({}));
      expect(text()).toContain('A$91,400 now');
      expect(text()).not.toContain('Share prices');
      cleanup();
      // The title has no amount of theirs here, so there is no price to date.
      at.data = { mode: 'supabase', portfolio: [lot] };
      at.money = { baseCurrency: 'USD', cashAvailable: 10 };
      render(await GoalPage({}));
      expect(text()).not.toContain('Share prices');
    } finally {
      vi.useRealTimers();
    }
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

describe('/goal, the Made-up view', () => {
  const open = async (params: Record<string, string>) => render(await RoadOf(await GoalPage({ searchParams: Promise.resolve(params) })));
  it('is asked for by the address, with the fee, for what the account says they have', async () => {
    at.madeUp.mockResolvedValue({ status: 'ready' });
    await open({ view: 'made-up', fee: '0.5' });
    expect(text()).toContain('made up beside 0 names');
    expect(at.madeUp).toHaveBeenLastCalledWith(goal, 91_400, 0.5);
    cleanup();
    // A fee that is not one is no fee.
    await open({ view: 'made-up', fee: '-3' });
    expect(at.madeUp).toHaveBeenLastCalledWith(goal, 91_400, 0);
    cleanup();
    await open({ view: 'other' });
    expect(text()).toContain('road over 0 names');
  });
  it('keeps the switch in place while a view is worked out, where there are two to switch between', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T03:00:00Z') });
    try {
      at.madeUp.mockReturnValue(new Promise(() => {}));
      render(await GoalPage({ searchParams: Promise.resolve({ view: 'made-up' }) }));
      expect(text()).toContain('Loading the range for your goal');
      expect(screen.getByRole('radio', { name: 'Made-up' }).getAttribute('aria-checked')).toBe('true');
    } finally {
      vi.useRealTimers();
    }
  });
  it.each([
    [null, 'The market history did not load.'],
    [{ status: 'unreadable' }, 'This goal could not be read.'],
    ['too_many', 'That is a lot of looks in a short time.'],
    ['too_many', 'Try again in a few minutes.'],
  ])('with %j says so, shows nothing in its place, and keeps the switch', async (answer, line) => {
    at.madeUp.mockResolvedValue(answer);
    await open({ view: 'made-up' });
    expect(text()).toContain(line);
    expect(text()).toContain('Nothing is shown in its place.');
    expect(screen.getByRole('radio', { name: 'The past' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Try again' }).length).toBeGreaterThan(0);
  });
});

describe('/goal, the monthly amount', () => {
  const december = { month: '2026-12-01', agreedAmount: 500, currency: 'AUD', dueOn: '2026-12-24', askedOn: '2026-12-25', answer: null, reason: null, answeredOn: null };
  beforeEach(() => {
    // 25 Dec 2026 in Sydney and in UTC: the day after this goal's day of the month.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T03:00:00Z') });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true }))));
    // A book in another currency draws no road, so the page is whole without waiting for one.
    at.money = { baseCurrency: 'USD', cashAvailable: 10 };
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks the monthly question at the top, the same piece as in the goal card on Home', async () => {
    at.months = { months: [], differs: true, keeps: true };
    render(await GoalPage({}));
    for (const words of ['Your A$500 for December', 'The 24th has passed.', 'Did you add it?']) expect(text()).toContain(words);
    // The month being asked about is listed under it as not answered: the page never says nothing was asked.
    expect(text()).not.toContain('Nothing asked yet');
    expect(text()).toContain('Not answered');
    // The question above is the one place to answer it.
    expect(screen.queryByRole('button', { name: 'Answer for December' })).toBeNull();
    expect(screen.getAllByRole('button').map((button) => button.textContent).slice(0, 3)).toEqual(['I did add it', 'We’ll double it next month', 'Had to skip the month']);
    expect(text().indexOf('Did you add it?')).toBeLessThan(text().indexOf('so no road is drawn'));
  });

  it('still lists the months of a reader who adds nothing each month now, to see and clear, and never asks', async () => {
    at.saved = { state: 'saved', goal: { ...goal, monthlyAddition: 0 } };
    const november = { ...december, month: '2026-11-01', dueOn: '2026-11-24', askedOn: '2026-11-25', answer: 'skipped', reason: 'car repairs', answeredOn: '2026-11-25' };
    at.months = { months: [december, november], differs: true, keeps: true };
    render(await GoalPage({}));
    for (const words of ['What you said', 'November', 'Had to skip the month · car repairs', 'December', 'Not answered']) expect(text()).toContain(words);
    // Never asked, and no month opens to be answered or changed.
    for (const words of ['Did you add it?', 'Your monthly amount']) expect(text()).not.toContain(words);
    expect(screen.queryByRole('button', { name: /^Answer/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /November/ })).toBeNull();
    // They can clear it, and the sheet does not speak of an amount they no longer add.
    fireEvent.click(screen.getByRole('button', { name: 'Clear these months' }));
    for (const words of ['Your answers for all 2 months and your reasons go for good.', 'Your goal stays.']) expect(text()).toContain(words);
    expect(text()).not.toContain('a month stay');
  });

  it('after Clear goal, still lists the months kept under the no-goal card, to see and clear', async () => {
    at.saved = { state: 'none' };
    const november = { ...december, month: '2026-11-01', dueOn: '2026-11-24', askedOn: '2026-11-25', answer: 'skipped', reason: 'car repairs', answeredOn: '2026-11-25' };
    at.months = { months: [december, november], differs: true, keeps: true };
    render(await GoalPage({}));
    // The card that says there is no goal, then what they said before.
    for (const words of ['What you said', 'November', 'Had to skip the month · car repairs', 'December', 'Not answered']) expect(text()).toContain(words);
    for (const words of ['Did you add it?', 'Your monthly amount']) expect(text()).not.toContain(words);
    expect(screen.queryByRole('button', { name: /^Answer/ })).toBeNull();
    // Clear is theirs to press, and its sheet speaks of no goal and no amount.
    fireEvent.click(screen.getByRole('button', { name: 'Clear these months' }));
    expect(text()).toContain('Your answers for all 2 months and your reasons go for good.');
    for (const words of ['Your goal stays', 'a month stay']) expect(text()).not.toContain(words);
  });

  it('after Clear goal with no month kept, or months that did not load, shows the no-goal card alone', async () => {
    at.saved = { state: 'none' };
    at.months = { months: [], differs: true, keeps: true };
    render(await GoalPage({}));
    for (const words of ['What you said', 'Nothing asked yet', 'Your months did not load']) expect(text()).not.toContain(words);
    cleanup();
    at.months = null;
    render(await GoalPage({}));
    for (const words of ['What you said', 'Your months did not load']) expect(text()).not.toContain(words);
  });

  it('shows no months to a reader who adds nothing each month and has none kept', async () => {
    at.saved = { state: 'saved', goal: { ...goal, monthlyAddition: 0 } };
    at.months = { months: [], differs: true, keeps: true };
    render(await GoalPage({}));
    for (const words of ['Did you add it?', 'What you said', 'Nothing asked yet', 'Your months did not load']) expect(text()).not.toContain(words);
  });

  it('does not ask again about a month already asked about on Home, and lists it to answer late', async () => {
    at.months = { months: [december], differs: true, keeps: true };
    render(await GoalPage({}));
    expect(text()).not.toContain('Did you add it?');
    expect(text()).toContain('Not answered');
    expect(screen.getByRole('button', { name: 'Answer for December' })).toBeTruthy();
  });

  it('says the months did not load, and asks nothing', async () => {
    render(await GoalPage({}));
    expect(text()).toContain('Your months did not load.');
    expect(text()).toContain('Nothing is shown in their place.');
    expect(text()).not.toMatch(/Did you add it\?|Nothing asked yet|Not answered/);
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
