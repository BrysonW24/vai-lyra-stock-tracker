/** @vitest-environment jsdom */
/** The monthly question in the goal card and the months on Your goal, as a reader uses them (goal-monthly-v3.html). */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computeGoalProgress } from '@/lib/goal';
import type { DepositMonth } from '@/lib/goal-deposits';
import type { SavedGoal } from '@/lib/goal-input';
import { monthlyNow } from '@/lib/goal-monthly';
import { colourNote, type ColourNote } from '@/lib/goal-colour';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh, back: vi.fn() }), usePathname: () => '/' }));
const { MonthlyQuestion } = await import('../MonthlyQuestion');
const { YourMonths } = await import('../YourMonths');
const { SimpleGoal } = await import('@/components/simple/SimpleGoal');
const { GoalColourNote } = await import('../GoalColourNote');

const goal: SavedGoal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-23', monthlyAddition: 500, additionDay: 23, currency: 'AUD' };
const kept = (month: string, answer: DepositMonth['answer'], over: Partial<DepositMonth> = {}): DepositMonth => ({ month, agreedAmount: 500, currency: 'AUD', dueOn: `${month.slice(0, 8)}23`, askedOn: `${month.slice(0, 8)}24`, answer, reason: null, answeredOn: answer ? `${month.slice(0, 8)}24` : null, ...over });
const SIX = [kept('2026-12-01', 'skipped', { reason: 'car repairs' }), kept('2026-11-01', 'added', { agreedAmount: 1000 }), kept('2026-10-01', 'double_next'), kept('2026-09-01', null), kept('2026-08-01', 'added'), kept('2026-07-01', 'added')];
const TODAY = '2026-12-24';
const asking = (with_: Parameters<typeof monthlyNow>[3] = {}) => monthlyNow(goal, SIX.slice(1), TODAY, with_)!;
const settled = () => monthlyNow(goal, SIX, TODAY)!;

type Call = { method: string; url: string; body: Record<string, unknown> | null };
const calls: Call[] = [];
let answerWith: (call: Call) => { status?: number; body: unknown } = () => ({ body: { ok: true } });
const sent = (method: string) => calls.filter((call) => call.method === method);
const text = () => document.body.textContent ?? '';
const buttons = () => screen.getAllByRole('button').map((button) => button.textContent);

beforeEach(() => {
  calls.length = 0;
  refresh.mockClear();
  answerWith = () => ({ body: { ok: true } });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const call = { method: init?.method ?? 'GET', url, body: init?.body ? JSON.parse(String(init.body)) : null };
    calls.push(call);
    const { status = 200, body } = answerWith(call);
    return new Response(JSON.stringify(body), { status });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the question in the goal card', () => {
  it('asks once, in the agreed words, with three answers and none picked out', async () => {
    render(<MonthlyQuestion monthly={asking()} />);
    for (const words of ['Your A$500 for December', 'The 23rd has passed.', 'Did you add it?', 'Lyra cannot see your bank, so it asks once.']) expect(text()).toContain(words);
    expect(buttons()).toEqual(['I did add it', 'We’ll double it next month', 'Had to skip the month']);
    // Shown is shown: the route is told, so a later visit does not ask again.
    await waitFor(() => expect(sent('POST')).toEqual([{ method: 'POST', url: '/api/account/goal/deposits', body: { today: TODAY, month: '2026-12-01' } }]));
    expect(text()).not.toMatch(/miss|behind|late/i);
  });

  it('draws nothing when there is nothing to ask, and tells the route nothing', () => {
    const { container } = render(<MonthlyQuestion monthly={settled()} />);
    expect(container.innerHTML).toBe('');
    expect(calls).toEqual([]);
  });

  it('keeps "I did add it" and puts one note in the question’s place', async () => {
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'I did add it' }));
    await screen.findByText('A$500 added for December');
    expect(sent('PUT')[0]!.body).toEqual({ today: TODAY, month: '2026-12-01', answer: 'added' });
    expect(text()).toContain('Next: A$500 on 23 Jan.');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('link', { name: 'See your months' }).getAttribute('href')).toBe('/goal#months');
    expect(text()).not.toContain('Did you add it?');
  });

  it('doubles the next amount once, to twice the usual', async () => {
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'We’ll double it next month' }));
    await screen.findByText('Double next month');
    expect(sent('PUT')[0]!.body).toMatchObject({ answer: 'double_next' });
    expect(text()).toContain('Next: A$1,000 on 23 Jan.');
  });

  it('asks why a month was skipped only if the reader wants to say, and keeps it with or without a reason', async () => {
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Had to skip the month' }));
    expect(sent('PUT')).toEqual([]);
    expect(buttons()).toEqual(['Save', 'No reason']);
    fireEvent.change(screen.getByRole('textbox', { name: /What got in the way/ }), { target: { value: '  car repairs ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('December skipped');
    expect(sent('PUT')[0]!.body).toEqual({ today: TODAY, month: '2026-12-01', answer: 'skipped', reason: 'car repairs' });
    cleanup();
    calls.length = 0;
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Had to skip the month' }));
    fireEvent.click(screen.getByRole('button', { name: 'No reason' }));
    await screen.findByText('December skipped');
    expect(sent('PUT')[0]!.body).toEqual({ today: TODAY, month: '2026-12-01', answer: 'skipped' });
  });

  it('says so and keeps the answers when the answer was not kept', async () => {
    answerWith = (call) => (call.method === 'PUT' ? { status: 500, body: { ok: false } } : { body: { ok: true } });
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'I did add it' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Lyra could not keep that answer.');
    expect(buttons()).toHaveLength(3);
    expect(text()).not.toContain('added for December');
  });
});

describe('the path starting again', () => {
  const GOAL_ROUTE = '/api/account/goal';
  const moved = () => calls.filter((call) => call.url === GOAL_ROUTE);

  it.each([['Had to skip the month', 'December skipped'], ['We’ll double it next month', 'Double next month']])('after "%s" the goal is saved again from today, the card is read again, and the note says so', async (answer, headline) => {
    render(<MonthlyQuestion monthly={asking({ amountNow: 91_400 })} />);
    fireEvent.click(screen.getByRole('button', { name: answer }));
    if (answer.startsWith('Had')) fireEvent.click(screen.getByRole('button', { name: 'No reason' }));
    await screen.findByText(headline);
    expect(moved()).toEqual([{ method: 'PUT', url: GOAL_ROUTE, body: { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 91_400, startDate: TODAY, monthlyAddition: 500, additionDay: 23 } }]);
    // The answer is kept before the path is moved.
    expect(calls.map((call) => `${call.method} ${call.url}`).filter((call) => call.startsWith('PUT'))).toEqual(['PUT /api/account/goal/deposits', `PUT ${GOAL_ROUTE}`]);
    expect(text()).toContain('The path starts again today.');
    expect(text()).toMatch(/It needs \d+(\.\d)?% a year\./);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('leaves the path alone after "I did add it"', async () => {
    render(<MonthlyQuestion monthly={asking({ amountNow: 91_400 })} />);
    fireEvent.click(screen.getByRole('button', { name: 'I did add it' }));
    await screen.findByText('A$500 added for December');
    expect(moved()).toEqual([]);
    expect(text()).not.toContain('starts again');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('keeps the answer and does not say the path moved when it could not be moved, or when what they have is not known', async () => {
    answerWith = (call) => (call.url === GOAL_ROUTE ? { status: 500, body: { ok: false } } : { body: { ok: true } });
    render(<MonthlyQuestion monthly={asking({ amountNow: 91_400 })} />);
    fireEvent.click(screen.getByRole('button', { name: 'We’ll double it next month' }));
    await screen.findByText('Double next month');
    expect(text()).not.toContain('starts again');
    expect(refresh).not.toHaveBeenCalled();
    cleanup();
    calls.length = 0;
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'We’ll double it next month' }));
    await screen.findByText('Double next month');
    expect(moved()).toEqual([]);
    expect(text()).not.toContain('starts again');
  });
});

describe('a different amount', () => {
  const added = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'I did add it' }));
    await screen.findByText('A$500 added for December');
  };

  it('is offered after "I did add it", and the note then says the amount given', async () => {
    render(<MonthlyQuestion monthly={asking({ differs: true })} />);
    await added();
    expect(screen.getByRole('link', { name: 'See your months' }).getAttribute('href')).toBe('/goal#months');
    fireEvent.click(screen.getByRole('button', { name: 'Different amount' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'What you added for December' }), { target: { value: '350' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('A$350 added for December');
    expect(sent('PUT').at(-1)!.body).toEqual({ today: TODAY, month: '2026-12-01', answer: 'added', amount: 350 });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Different amount' })).toBeTruthy();
  });

  it('sends nothing for an amount that is not one, and says what to enter', async () => {
    render(<MonthlyQuestion monthly={asking({ differs: true })} />);
    await added();
    fireEvent.click(screen.getByRole('button', { name: 'Different amount' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'lots' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter an amount above zero.')).toBeTruthy();
    expect(sent('PUT')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(text()).toContain('A$500 added for December');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('says so and keeps the agreed amount when the amount was not kept', async () => {
    answerWith = (call) => (call.body?.amount ? { status: 500, body: { ok: false } } : { body: { ok: true } });
    render(<MonthlyQuestion monthly={asking({ differs: true })} />);
    await added();
    fireEvent.click(screen.getByRole('button', { name: 'Different amount' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '350' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Lyra could not keep that amount.');
    expect(text()).toContain('A$500 added for December');
  });

  it('is not offered where there is nowhere to keep it yet', async () => {
    render(<MonthlyQuestion monthly={asking()} />);
    await added();
    expect(screen.queryByRole('button', { name: 'Different amount' })).toBeNull();
  });
});

const progress = computeGoalProgress({ equity: 91_400, investedBasis: 80_000, targetAmount: 250_000, currency: 'AUD' });
const card = (monthly: ReturnType<typeof monthlyNow>, colour?: ColourNote | null) => (
  <SimpleGoal goal={progress} actions={[]} currency="AUD" bookValue={86_400} cash={5_000} canSetTarget currentTarget={250_000} goalCurrency="AUD" plan={{ state: 'saved', rate: null, standing: ['The path says A$89,126 by now: A$2,274 ahead.'], road: null, monthly, ...(colour === undefined ? {} : { colour }) }} />
);


describe('the goal card on Home', () => {
  it('has the question in the page as it is first drawn, under the path line, so nothing moves when it loads', () => {
    const html = renderToStaticMarkup(card(asking()));
    expect(html).toContain('Did you add it?');
    expect(html.indexOf('The path says')).toBeLessThan(html.indexOf('Did you add it?'));
    expect(renderToStaticMarkup(card(settled()))).not.toContain('Did you add it?');
    expect(renderToStaticMarkup(card(null))).not.toContain('Did you add it?');
  });

  it('keeps the question on the page when the page is read again after it has been shown', () => {
    const { rerender } = render(card(asking()));
    rerender(card(settled()));
    expect(text()).toContain('Did you add it?');
  });
});

describe('the colour in the goal card', () => {
  const amber = colourNote({ state: 'amber', changePct: -3.1, reasons: [{ symbol: 'NVDA', currency: 'USD', change: -820 }, { symbol: 'BHP.AX', currency: 'AUD', change: -960 }] })!;
  const red = colourNote({ state: 'red', changePct: -4.6, reasons: [{ symbol: 'NVDA', currency: 'USD', change: -1450 }] })!;

  it('says how far the shares fell and which took the most off, and opens what amber means on a press', () => {
    render(<GoalColourNote note={amber} />);
    for (const words of ['Your shares fell 3.1% in a month', 'NVDA took off US$820.', 'BHP.AX took off A$960.']) expect(text()).toContain(words);
    expect(text()).not.toContain('Amber starts when');
    fireEvent.click(screen.getByRole('button', { name: 'What amber means' }));
    for (const words of ['Amber starts when your shares lose more than 1% in a month', 'It stays, even when the loss gets smaller', 'Each share counts only while you held it']) expect(text()).toContain(words);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(text()).not.toContain('Amber starts when');
    expect(screen.getByRole('button', { name: 'What amber means' })).toBeTruthy();
  });

  it('red says it is the third fall in a row, and opens what red means', () => {
    render(<GoalColourNote note={red} />);
    expect(document.querySelector('[data-goal-colour="trouble"]')).toBeTruthy();
    expect(text()).toContain('The third fall in a row of more than 1%.');
    fireEvent.click(screen.getByRole('button', { name: 'What red means' }));
    expect(text()).toContain('Red means your shares lost more than 1% in each of the last three months.');
  });

  it('when Lyra cannot tell, names the share and links to where the date is added, with nothing to open', () => {
    render(<GoalColourNote note={colourNote({ state: 'unreadable', symbol: 'BHP.AX', missing: 'buy date' })!} />);
    expect(text()).toContain('Lyra cannot tell if your shares went backwards');
    expect(text()).toContain('BHP.AX has no buy date.');
    expect(screen.getByRole('link', { name: 'Add the date' }).getAttribute('href')).toBe('/holdings');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is in the card as first drawn: after the path line and before the question', () => {
    const html = renderToStaticMarkup(card(asking(), amber));
    const at = (words: string) => html.indexOf(words);
    expect(at('The path says')).toBeGreaterThan(-1);
    expect(at('The path says')).toBeLessThan(at('Your shares fell 3.1% in a month'));
    expect(at('Your shares fell 3.1% in a month')).toBeLessThan(at('Did you add it?'));
  });

  it('draws no colour for a reader who is only behind the path', () => {
    const behind = (
      <SimpleGoal goal={progress} actions={[]} currency="AUD" bookValue={86_400} cash={5_000} canSetTarget currentTarget={250_000} goalCurrency="AUD" plan={{ state: 'saved', rate: null, standing: ['The path says A$95,000 by now: A$3,600 behind.'], road: null, colour: null }} />
    );
    const html = renderToStaticMarkup(behind);
    expect(html).toContain('A$3,600 behind.');
    expect(html).not.toContain('data-goal-colour');
    expect(html).not.toMatch(/bg-accent-tint|bg-negative-tint/);
  });
});

describe('your months, on Your goal', () => {
  const history = (months: DepositMonth[]) => ({ body: { ok: true, ask: null, next: settled().next, history: months } });

  it('lists what was said, newest first, with the amounts and the total', () => {
    render(<YourMonths monthly={settled()} months={SIX} />);
    for (const words of ['Your monthly amount', 'A$500 on the 23rd of each month', '23 Jan', 'Next', 'What you said', 'You added A$2,000, in 3 of 6 months.']) expect(text()).toContain(words);
    const rows = within(screen.getByRole('region', { name: 'What you said' })).getAllByRole('listitem').map((row) => row.textContent);
    expect(rows).toEqual(['DecemberA$0Had to skip the month · car repairs', 'NovemberA$1,000I did add it', 'OctoberA$0We’ll double it next month', 'SeptemberNot answeredAnswer', 'AugustA$500I did add it', 'JulyA$500I did add it']);
    expect(document.querySelector('#months')).toBeTruthy();
  });

  it('answers a month late: nothing is picked until the reader picks, and the list is read again', async () => {
    answerWith = (call) => (call.method === 'GET' ? history(SIX.map((month) => (month.month === '2026-09-01' ? { ...month, answer: 'added', answeredOn: TODAY } : month))) : { body: { ok: true } });
    render(<YourMonths monthly={settled()} months={SIX} />);
    fireEvent.click(screen.getByRole('button', { name: 'Answer for September' }));
    const sheet = within(screen.getByRole('dialog', { name: 'September' }));
    expect(sheet.getByText('A$500, due 23 Sep.')).toBeTruthy();
    expect(sheet.getByText('Not answered yet.')).toBeTruthy();
    expect(sheet.getAllByRole('radio').map((radio) => (radio as HTMLInputElement).checked)).toEqual([false, false, false]);
    expect((sheet.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    for (const words of ['A$500 for September', 'Next: A$1,000 on 23 Jan', 'You can say why, or not']) expect(sheet.getByText(words)).toBeTruthy();
    fireEvent.click(sheet.getByRole('radio', { name: 'I did add it' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent('PUT')[0]!.body).toEqual({ today: TODAY, month: '2026-09-01', answer: 'added' });
    expect(text()).toContain('You added A$2,500, in 4 of 6 months.');
    expect(screen.queryByRole('button', { name: 'Answer for September' })).toBeNull();
  });

  it('changes an answer, with the one given already picked and a reason only for a skipped month', async () => {
    answerWith = (call) => (call.method === 'GET' ? history(SIX) : { body: { ok: true } });
    render(<YourMonths monthly={settled()} months={SIX} />);
    fireEvent.click(screen.getByRole('button', { name: /December/ }));
    const sheet = within(screen.getByRole('dialog', { name: 'December' }));
    expect((sheet.getByRole('radio', { name: 'Had to skip the month' }) as HTMLInputElement).checked).toBe(true);
    expect((sheet.getByRole('textbox') as HTMLInputElement).value).toBe('car repairs');
    fireEvent.click(sheet.getByRole('radio', { name: 'I did add it' }));
    expect(sheet.queryByRole('textbox')).toBeNull();
    fireEvent.click(sheet.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent('PUT')).toHaveLength(1));
    // A reason typed for a skipped month never goes with another answer.
    expect(sent('PUT')[0]!.body).toEqual({ today: TODAY, month: '2026-12-01', answer: 'added' });
  });

  it('asks before clearing, says what goes and what stays, and clears only on the second press', async () => {
    answerWith = (call) => (call.method === 'GET' ? history([]) : { body: { ok: true } });
    render(<YourMonths monthly={settled()} months={SIX} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear these months' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Clear these months?' }));
    expect(sheet.getByRole('alert').textContent).toContain('All 6 months and your reasons go for good.');
    expect(sheet.getByRole('alert').textContent).toContain('Your goal and your A$500 a month stay.');
    expect(sent('DELETE')).toEqual([]);
    fireEvent.click(sheet.getByRole('button', { name: 'Keep them' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent('DELETE')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Clear these months' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear these months' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Told the reader's day, so the route keeps the question from coming back.
    expect(sent('DELETE')[0]!.url).toBe(`/api/account/goal/deposits?today=${TODAY}`);
    expect(screen.queryByRole('region', { name: 'What you said' })).toBeNull();
    expect(text()).toContain('A$500 on the 23rd of each month');
  });

  it('keeps the months and says so when a change was not kept', async () => {
    answerWith = (call) => (call.method === 'DELETE' ? { status: 500, body: { ok: false } } : { body: { ok: true } });
    render(<YourMonths monthly={settled()} months={SIX} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear these months' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear these months' }));
    expect(await screen.findByText('Lyra could not clear your months.')).toBeTruthy();
    expect(text()).toContain('You added A$2,000, in 3 of 6 months.');
  });
});
