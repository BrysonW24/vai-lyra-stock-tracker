// @vitest-environment jsdom
/**
 * The goal question in setup (goal-in-setup-b-v3.html): nothing is filled in for the reader, a currency is asked
 * only where the account has none and one already saved is never changed, a save that failed keeps the answers, and
 * the saved goal leads on to the next question.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import { goalRoad, type GoalRoad } from '@/lib/goal-road';
import { GoalQuestion } from '../GoalQuestion';

/** A goal with nothing to draw: Home's card would offer a link here. */
const NOTHING: GoalRoad = { status: 'nothing', lines: ['There is no range to draw for this goal.'], button: 'Change your goal' };
/** A range that is drawn, for a goal with nothing added each month: Home's card puts a button to another page under it. */
const DRAWN = goalRoad(
  { plan: { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 0, currency: 'AUD' }, amountNow: 91_400, today: '2026-12-25' },
  { firstMonth: '1930-01', moves: Array.from({ length: 1163 }, (_, i) => 1.006 + 0.04 * Math.sin(i * 1.7) + 0.02 * Math.sin(i / 37)) },
  null,
);

let currency: string | null;
let goal: object | null;
let goalSaves: boolean;
let readFails: boolean;
let fall: number | null;
/** What the market history was asked for. */
let roadAsked: Record<string, unknown>[];
let road: GoalRoad | null;
let writes: { url: string; method: string; body: Record<string, unknown> }[];

beforeEach(() => {
  currency = 'AUD';
  goal = null;
  goalSaves = true;
  readFails = false;
  fall = null;
  roadAsked = [];
  road = NOTHING;
  writes = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
    if (url === '/api/account/goal/road') {
      roadAsked.push(JSON.parse(String(init?.body ?? '{}')));
      return road ? reply({ ok: true, road }) : reply({ ok: false }, 500);
    }
    if (init?.method && init.method !== 'GET') {
      writes.push({ url, method: init.method, body: init.body ? JSON.parse(String(init.body)) : {} });
      if (url === '/api/account/goal' && !goalSaves) return reply({ ok: false }, 500);
      return reply({ ok: true });
    }
    if (readFails) return reply({ ok: false }, 500);
    if (url === '/api/account') return reply({ account: { profile: { base_currency: currency } } });
    if (url === '/api/account/goal') return reply({ ok: true, goal });
    return reply({ ok: true, limitPct: fall });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function typeAGoal() {
  await screen.findByLabelText('Target');
  type('Target', '120000');
  type('By', `Dec ${new Date().getFullYear() + 8}`);
  type('Have now', '40000');
  type('Add a month', '400');
}
const sentTo = (url: string) => writes.filter((write) => write.url === url);

describe('the goal question in setup', () => {
  it('opens with nothing typed for the reader, and no limit suggested', async () => {
    render(<GoalQuestion onNext={() => {}} />);
    for (const label of ['Target', 'By', 'Have now', 'Add a month', 'Deepest fall you would sit through']) {
      expect(((await screen.findByLabelText(label)) as HTMLInputElement).value).toBe('');
    }
    expect(screen.queryByRole('group', { name: 'Your currency' })).toBeNull();
    expect(screen.getByText('Type a target and a date to see what it needs')).toBeTruthy();
    // The limit is measured from the peak, as Portfolio's fall chart measures it, never from today's value.
    expect(screen.getByText('Below your peak, like 20%')).toBeTruthy();
    expect(screen.queryByText(/today's value/)).toBeNull();
  });

  it('keeps the answer, the choice, the four boxes and the arithmetic in one card, with the limit in its own', async () => {
    render(<GoalQuestion onNext={() => {}} />);
    const card = within(await screen.findByRole('region', { name: 'Your goal' }));
    expect(card.getByText('Type a target and a date to see what it needs')).toBeTruthy();
    expect((card.getByLabelText('By') as HTMLInputElement).placeholder).toBe('e.g. Dec 2034');
    expect(card.getAllByRole('radio').map((choice) => choice.textContent)).toEqual(['An amount', 'A rate a year']);
    expect(card.queryByLabelText('Deepest fall you would sit through')).toBeNull();
    // Nothing has been worked out yet, so there is no arithmetic to speak of.
    expect(screen.queryByText(/^Arithmetic on/)).toBeNull();
    await typeAGoal();
    expect(card.getByRole('region', { name: 'What it needs' })).toBeTruthy();
    expect(card.getByText('Arithmetic on your four answers.')).toBeTruthy();
    expect(card.getByText('Not a forecast.')).toBeTruthy();
    expect(card.queryByText('Type a target and a date to see what it needs')).toBeNull();
  });

  it('says "four answers" only once all four boxes are filled', async () => {
    render(<GoalQuestion onNext={() => {}} />);
    await screen.findByLabelText('Target');
    type('Target', '120000');
    expect(screen.getByText('Enter a starting amount or a monthly amount.')).toBeTruthy();
    expect(screen.getByText('Arithmetic on your answers.')).toBeTruthy();
    expect(screen.queryByText('Arithmetic on your four answers.')).toBeNull();
    await typeAGoal();
    expect(screen.getByText('Arithmetic on your four answers.')).toBeTruthy();
    type('Have now', '');
    expect(screen.getByText('Arithmetic on your answers.')).toBeTruthy();
  });

  it('saves the goal and the limit, never the currency an account already has, then leads on', async () => {
    const onNext = vi.fn();
    render(<GoalQuestion onNext={onNext} />);
    await typeAGoal();
    type('Deepest fall you would sit through', '25');
    fireEvent.click(screen.getByRole('button', { name: 'Save and go on' }));
    expect(await screen.findByText('Goal saved')).toBeTruthy();
    expect(sentTo('/api/account')).toHaveLength(0);
    expect(sentTo('/api/account/goal')[0]?.body).toMatchObject({ kind: 'amount', targetValue: 120000, startAmount: 40000, monthlyAddition: 400 });
    expect(sentTo('/api/account/fall-limit')[0]?.body).toEqual({ limitPct: 25 });
    expect(screen.getByText('25%')).toBeTruthy();
    // The market yardstick is asked for the goal just saved. With nothing to draw it says so, and offers no way out of setup.
    expect(await screen.findByText('There is no range to draw for this goal.')).toBeTruthy();
    expect(roadAsked).toEqual([{ amountNow: 40000, currency: 'AUD' }]);
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('leaves the limit unset when the box is blank', async () => {
    render(<GoalQuestion onNext={() => {}} />);
    await typeAGoal();
    fireEvent.click(screen.getByRole('button', { name: 'Save and go on' }));
    expect(await screen.findByText('Goal saved')).toBeTruthy();
    expect(sentTo('/api/account/fall-limit')).toHaveLength(0);
    expect(screen.getByText('Not set')).toBeTruthy();
  });

  it('clears a limit the account already has when the box is emptied', async () => {
    fall = 30;
    render(<GoalQuestion onNext={() => {}} />);
    await typeAGoal();
    expect((screen.getByLabelText('Deepest fall you would sit through') as HTMLInputElement).value).toBe('30');
    type('Deepest fall you would sit through', '');
    fireEvent.click(screen.getByRole('button', { name: 'Save and go on' }));
    expect(await screen.findByText('Goal saved')).toBeTruthy();
    expect(sentTo('/api/account/fall-limit').map((write) => write.method)).toEqual(['DELETE']);
    expect(screen.getByText('Not set')).toBeTruthy();
  });

  it('asks an account with no currency for one first, and saves it before the goal', async () => {
    currency = null;
    render(<GoalQuestion onNext={() => {}} />);
    const choices = await screen.findByRole('group', { name: 'Your currency' });
    expect(choices.querySelector('[aria-pressed="true"]')).toBeNull();
    // The boxes wait for a currency: they sit in a disabled group.
    expect(screen.getByLabelText('Target').matches(':disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'AUD' }));
    await typeAGoal();
    fireEvent.click(screen.getByRole('button', { name: 'Save and go on' }));
    expect(await screen.findByText('Goal saved')).toBeTruthy();
    expect(writes.map((write) => write.url)).toEqual(['/api/account', '/api/account/goal']);
    expect(sentTo('/api/account')[0]?.body).toEqual({ baseCurrency: 'AUD' });
  });

  it('says the goal was not saved and keeps the answers, then saves on Try again', async () => {
    goalSaves = false;
    render(<GoalQuestion onNext={() => {}} />);
    await typeAGoal();
    fireEvent.click(screen.getByRole('button', { name: 'Save and go on' }));
    const notice = await screen.findByRole('alert');
    expect(notice.textContent).toContain('Your goal was not saved.');
    expect(notice.textContent).toContain('Your answers are still here.');
    expect((screen.getByLabelText('Target') as HTMLInputElement).value).not.toBe('');
    expect(screen.getByRole('region', { name: 'What it needs' })).toBeTruthy();
    goalSaves = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Goal saved')).toBeTruthy();
  });

  it('refuses a limit that is not a whole percent from 1 to 90, and saves nothing', async () => {
    render(<GoalQuestion onNext={() => {}} />);
    await typeAGoal();
    type('Deepest fall you would sit through', '120');
    fireEvent.click(screen.getByRole('button', { name: 'Save and go on' }));
    expect(await screen.findByText('Enter a whole percent from 1 to 90, or leave it blank.')).toBeTruthy();
    expect(writes).toHaveLength(0);
  });

  it('opens on a goal the account already has, with a way to change it', async () => {
    goal = { kind: 'amount', targetValue: 120000, targetDate: '2034-12-31', startAmount: 40000, startDate: '2026-12-25', monthlyAddition: 400, currency: 'AUD', additionDay: 25 };
    render(<GoalQuestion onNext={() => {}} />);
    expect(await screen.findByText('Goal saved')).toBeTruthy();
    expect(screen.getByText(/120,000 by Dec 2034$/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change it' }));
    expect(((await screen.findByLabelText('By')) as HTMLInputElement).value).toBe('Dec 2034');
  });

  it('draws the market range with no way out of setup, even with nothing added each month', async () => {
    road = DRAWN;
    goal = { kind: 'amount', targetValue: 250000, targetDate: '2034-06-30', startAmount: 82000, startDate: '2026-06-24', monthlyAddition: 0, currency: 'AUD', additionDay: 25 };
    render(<GoalQuestion onNext={() => {}} />);
    expect(DRAWN.status).toBe('ready');
    expect(await screen.findByText('The past replayed.')).toBeTruthy();
    // The credit for the market figures opens in a new tab and stays. Nothing leads to another page of the app.
    expect(document.querySelector('a[href^="/"]')).toBeNull();
    expect(screen.queryByText('Add a monthly amount')).toBeNull();
    // Where the range's figures are from is still said, as plain words.
    expect(document.body.textContent).toContain('US shares with dividends');
    expect(document.body.textContent?.replace(/\u00a0/g, ' ')).toContain('Research, not advice');
  });

  it('says the road did not load, whatever the reason, and offers Try again only', async () => {
    road = null;
    goal = { kind: 'amount', targetValue: 120000, targetDate: '2034-12-31', startAmount: 40000, startDate: '2026-12-25', monthlyAddition: 400, currency: 'AUD', additionDay: 25 };
    render(<GoalQuestion onNext={() => {}} />);
    expect(await screen.findByText('The road did not load.')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    road = NOTHING;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('There is no range to draw for this goal.')).toBeTruthy();
  });

  it('says the account could not be read, and reads again on Try again', async () => {
    readFails = true;
    render(<GoalQuestion onNext={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Your account could not be read just now.');
    expect(screen.queryByLabelText('Target')).toBeNull();
    readFails = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByLabelText('Target')).toBeTruthy());
  });

  it('asks for no currency, and saves none, when only the account could not be read', async () => {
    const answers = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
      url === '/api/account' && !init?.method ? { ok: false, status: 503, json: async () => ({ ok: false, readFailed: true }) } : answers(url, init));
    render(<GoalQuestion onNext={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Your account could not be read just now.');
    expect(screen.queryByLabelText('Target')).toBeNull();
    expect(writes).toEqual([]);
  });
});
