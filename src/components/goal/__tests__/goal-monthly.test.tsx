/** @vitest-environment jsdom */
/** The monthly question in the goal card and the months on Your goal, as a reader uses them (goal-monthly-v3.html). */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computeGoalProgress } from '@/lib/goal';
import type { DepositMonth } from '@/lib/goal-deposits';
import type { SavedGoal } from '@/lib/goal-input';
import { monthlyNow } from '@/lib/goal-monthly';
import { colourNote, type ColourNote } from '@/lib/goal-colour';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh, back: vi.fn() }), usePathname: () => '/' }));
const { MonthlyQuestion } = await import('../MonthlyQuestion');
const { MonthsNotLoaded, YourMonths } = await import('../YourMonths');
const { SimpleGoal } = await import('@/components/simple/SimpleGoal');
const { GoalColourNote, forgetGoalColourOpen } = await import('../GoalColourNote');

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

/** What the browser says is on the screen, for the tests that say it. Without it the page cannot tell, and drawn counts as asked. */
let onScreen: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null;
class Watch {
  constructor(seen: (entries: Array<{ isIntersecting: boolean }>) => void) {
    onScreen = seen;
  }
  observe() {}
  disconnect() {}
}

beforeEach(() => {
  forgetGoalColourOpen();
  refresh.mockClear();
  onScreen = null;
  window.sessionStorage.clear();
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
    await waitFor(() => expect(text()).toContain('A$500 added for December'));
    expect(sent('PUT')[0]!.body).toEqual({ today: TODAY, month: '2026-12-01', answer: 'added' });
    expect(text()).toContain('Next: A$500 on 23 Jan.');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('link', { name: 'See your months' }).getAttribute('href')).toBe('/goal#months');
    expect(text()).not.toContain('Did you add it?');
  });

  it('doubles the next amount once, to twice the usual', async () => {
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'We’ll double it next month' }));
    await waitFor(() => expect(text()).toContain('Double next month'));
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
    await waitFor(() => expect(text()).toContain('December skipped'));
    expect(sent('PUT')[0]!.body).toEqual({ today: TODAY, month: '2026-12-01', answer: 'skipped', reason: 'car repairs' });
    cleanup();
    calls.length = 0;
    // Another device: this one remembers the month it answered, and would not ask again.
    window.sessionStorage.clear();
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Had to skip the month' }));
    fireEvent.click(screen.getByRole('button', { name: 'No reason' }));
    await waitFor(() => expect(text()).toContain('December skipped'));
    expect(sent('PUT')[0]!.body).toEqual({ today: TODAY, month: '2026-12-01', answer: 'skipped' });
  });

  it('says so and keeps the answers when the answer was not kept', async () => {
    answerWith = (call) => (call.method === 'PUT' ? { status: 500, body: { ok: false } } : { body: { ok: true } });
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'I did add it' }));
    const alert = await screen.findByRole('alert');
    // The drawn words, between the question and its answers.
    expect(alert.textContent).toContain('Your answer was not saved.');
    expect(alert.textContent).toContain('Pick it again, or answer later on Your goal.');
    expect(text().indexOf('Did you add it?')).toBeLessThan(text().indexOf('Your answer was not saved.'));
    expect(text().indexOf('Your answer was not saved.')).toBeLessThan(text().indexOf('I did add it'));
    expect(refresh).not.toHaveBeenCalled();
    expect(buttons()).toHaveLength(3);
    expect(text()).not.toContain('added for December');
  });

  it('does not say an answer was not saved when no reply came back, and points to the months', async () => {
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') throw new TypeError('Failed to fetch');
      return Response.json({ ok: true });
    });
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'I did add it' }));
    const said = (await screen.findByRole('alert')).textContent?.replace(/\s+/g, ' ');
    expect(said).toContain("Lyra can't tell whether that saved.");
    expect(said).not.toContain('was not saved');
    expect(screen.getByRole('link', { name: 'See your months' }).getAttribute('href')).toBe('/goal#months');
    expect(buttons()).toHaveLength(3);
  });

  it('says they are signed out, with the place to sign in, and keeps the reason they typed', async () => {
    answerWith = (call) => (call.method === 'PUT' ? { status: 401, body: { ok: false, error: 'Sign in to see your monthly amount.' } } : { body: { ok: true } });
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Had to skip the month' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'car repairs' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const said = (await screen.findByRole('alert')).textContent;
    expect(said).toContain('You are signed out.');
    expect(said).toContain('Your answer was not saved.');
    expect(said).not.toContain('Pick it again');
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('car repairs');
  });

  it("cannot tell whether it saved when a gateway answers in the route's place", async () => {
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => (init?.method === 'PUT' ? new Response('<html>Gateway timeout</html>', { status: 504 }) : Response.json({ ok: true })));
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'I did add it' }));
    const said = (await screen.findByRole('alert')).textContent;
    expect(said).toContain("Lyra can't tell whether that saved.");
    expect(said).not.toContain('was not saved');
  });

  describe('on Your goal, with the months read before the answer', () => {
    const asked = { ...SIX[0]!, answer: null, reason: null, answeredOn: null };
    let months: () => Promise<Response>;
    const noReply = async () => {
      vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
        if (init?.method === 'PUT') throw new TypeError('Failed to fetch');
        return init?.method ? Response.json({ ok: true }) : months();
      });
      render(
        <>
          <MonthlyQuestion monthly={asking()} card />
          <YourMonths monthly={asking()} months={SIX.slice(1)} />
        </>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Had to skip the month' }));
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'car repairs' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      const link = await screen.findByRole('link', { name: 'See your months' });
      // Nothing is read again until they go to their months, so what they typed is still there.
      expect(refresh).not.toHaveBeenCalled();
      link.addEventListener('click', (event) => event.preventDefault());
      fireEvent.click(link);
    };
    const list = () => document.querySelector('#months')!.textContent;

    it('reads the months again from the link, lists the answer that was kept and asks no more', async () => {
      let release!: (read: Response) => void;
      months = () => new Promise((done) => { release = done; });
      await noReply();
      // The list from before the answer is not shown while it is read.
      expect(list()).toBe('Reading your months again...');
      await act(async () => release(Response.json({ ok: true, history: SIX, next: null })));
      await waitFor(() => expect(list()).toContain('car repairs'));
      expect(document.querySelector('[data-monthly]')).toBeNull();
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('keeps the question and the reason when the answer was not kept', async () => {
      months = async () => Response.json({ ok: true, history: [asked, ...SIX.slice(1)], next: null });
      await noReply();
      await waitFor(() => expect(list()).toContain('What you said'));
      expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('car repairs');
      expect(refresh).not.toHaveBeenCalled();
    });

    it('says the months did not load when they cannot be read, and reads them on Try again', async () => {
      months = async () => { throw new TypeError('Failed to fetch'); };
      await noReply();
      await waitFor(() => expect(list()).toContain('Your months did not load.'));
      expect(list()).not.toContain('December');
      months = async () => Response.json({ ok: true, history: SIX, next: null });
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(list()).toContain('car repairs'));
    });
  });
});

describe('the path starting again', () => {
  const NOW = { keeps: true, amountNow: 91_400 };
  const LINES = ['The path starts again today.', 'It needs 9.5% a year.'];

  it('says before an answer, in one line, that a skipped or doubled month starts the path again', () => {
    render(<MonthlyQuestion monthly={asking(NOW)} />);
    expect(text()).toContain('After a skipped or doubled month, your path starts again from today’s amount.');
    fireEvent.click(screen.getByRole('button', { name: 'Had to skip the month' }));
    // Still said where the reason is asked for, before the answer is saved.
    expect(text()).toContain('your path starts again from today’s amount.');
    expect(sent('PUT')).toEqual([]);
  });

  it.each([['Had to skip the month', 'December skipped', 'skipped'], ['We’ll double it next month', 'Double next month', 'double_next']])('after "%s" the route is given what they have today, and the note says what the route did', async (answer, headline, kept) => {
    answerWith = (call) => ({ body: call.method === 'PUT' ? { ok: true, restarted: LINES } : { ok: true } });
    render(<MonthlyQuestion monthly={asking(NOW)} />);
    fireEvent.click(screen.getByRole('button', { name: answer }));
    if (answer.startsWith('Had')) fireEvent.click(screen.getByRole('button', { name: 'No reason' }));
    await waitFor(() => expect(text()).toContain(headline));
    // One save, to the months: the goal itself is never sent from the page, so nothing drawn earlier can be put back.
    expect(sent('PUT')).toEqual([{ method: 'PUT', url: '/api/account/goal/deposits', body: { today: TODAY, month: '2026-12-01', answer: kept, amountNow: 91_400 } }]);
    expect(text()).toContain('The path starts again today.');
    expect(text()).toContain('It needs 9.5% a year.');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('leaves the path alone after "I did add it"', async () => {
    render(<MonthlyQuestion monthly={asking(NOW)} />);
    fireEvent.click(screen.getByRole('button', { name: 'I did add it' }));
    await waitFor(() => expect(text()).toContain('A$500 added for December'));
    expect(sent('PUT').map((call) => call.body)).toEqual([{ today: TODAY, month: '2026-12-01', answer: 'added' }]);
    expect(text()).not.toContain('starts again');
  });

  it('does not say the path moved when the route did not move it', async () => {
    render(<MonthlyQuestion monthly={asking(NOW)} />);
    fireEvent.click(screen.getByRole('button', { name: 'We’ll double it next month' }));
    await waitFor(() => expect(text()).toContain('Double next month'));
    expect(text()).not.toContain('starts again');
  });

  it.each([
    ['what they have is not known', { keeps: true }],
    ['the earlier start has nowhere to be kept', { amountNow: 91_400 }],
  ])('promises nothing and sends no amount when %s', async (_why, now) => {
    render(<MonthlyQuestion monthly={asking(now)} />);
    expect(text()).not.toContain('starts again');
    fireEvent.click(screen.getByRole('button', { name: 'We’ll double it next month' }));
    await waitFor(() => expect(text()).toContain('Double next month'));
    expect(sent('PUT').map((call) => call.body)).toEqual([{ today: TODAY, month: '2026-12-01', answer: 'double_next' }]);
    expect(text()).not.toContain('starts again');
  });
});

describe('a different amount', () => {
  const added = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'I did add it' }));
    await waitFor(() => expect(text()).toContain('A$500 added for December'));
  };

  it('is offered after "I did add it", and the note then says the amount given', async () => {
    render(<MonthlyQuestion monthly={asking({ differs: true })} />);
    await added();
    expect(screen.getByRole('link', { name: 'See your months' }).getAttribute('href')).toBe('/goal#months');
    fireEvent.click(screen.getByRole('button', { name: 'Different amount' }));
    // The box takes the focus when it opens.
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'What you added for December' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'What you added for December' }), { target: { value: '350' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(text()).toContain('A$350 added for December'));
    // And its button takes it back, after a save and after Cancel.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Different amount' })));
    fireEvent.click(screen.getByRole('button', { name: 'Different amount' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Different amount' }));
    expect(sent('PUT').at(-1)!.body).toEqual({ today: TODAY, month: '2026-12-01', answer: 'added', amount: 350 });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Different amount' })).toBeTruthy();
    // The page is read again after the answer and again after the amount, so Your months lists the amount and the total as they now are.
    expect(refresh).toHaveBeenCalledTimes(2);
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

  it('says they are signed out when the amount was not kept for that, and keeps what they typed', async () => {
    answerWith = (call) => (call.body?.amount ? { status: 401, body: { ok: false } } : { body: { ok: true } });
    render(<MonthlyQuestion monthly={asking({ differs: true })} />);
    await added();
    fireEvent.click(screen.getByRole('button', { name: 'Different amount' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '350' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe('You are signed out, so that amount was not saved.');
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('350');
  });

  it('is not offered where there is nowhere to keep it yet', async () => {
    render(<MonthlyQuestion monthly={asking()} />);
    await added();
    expect(screen.queryByRole('button', { name: 'Different amount' })).toBeNull();
  });
});

describe('asked once, across Home and Your goal', () => {
  it('counts the question as asked only once it is on the screen', () => {
    vi.stubGlobal('IntersectionObserver', Watch);
    render(<MonthlyQuestion monthly={asking()} />);
    expect(text()).toContain('Did you add it?');
    expect(sent('POST')).toEqual([]);
    act(() => onScreen!([{ isIntersecting: false }]));
    expect(sent('POST')).toEqual([]);
    act(() => onScreen!([{ isIntersecting: true }]));
    expect(sent('POST').map((call) => call.body)).toEqual([{ today: TODAY, month: '2026-12-01' }]);
  });

  it('keeps an answer given before the question was counted as asked', async () => {
    vi.stubGlobal('IntersectionObserver', Watch);
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'I did add it' }));
    await waitFor(() => expect(text()).toContain('A$500 added for December'));
    expect(sent('PUT').map((call) => call.body)).toEqual([{ today: TODAY, month: '2026-12-01', answer: 'added' }]);
  });

  it('reads the page again once an answer is kept, so the other place stops asking', async () => {
    render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'I did add it' }));
    await waitFor(() => expect(text()).toContain('A$500 added for December'));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('keeps the note in the question’s place when the page it sits on is read again', async () => {
    const { rerender } = render(<MonthlyQuestion monthly={asking()} card />);
    fireEvent.click(screen.getByRole('button', { name: 'We’ll double it next month' }));
    await waitFor(() => expect(text()).toContain('Double next month'));
    rerender(<MonthlyQuestion monthly={settled()} card />);
    expect(text()).toContain('Double next month');
    expect(text()).toContain('Next: A$1,000 on 23 Jan.');
  });

  it('does not ask again on a page the browser kept from before the answer', async () => {
    const first = render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Had to skip the month' }));
    fireEvent.click(screen.getByRole('button', { name: 'No reason' }));
    await waitFor(() => expect(text()).toContain('December skipped'));
    first.unmount();
    calls.length = 0;
    // Back to a page drawn before the answer: the same question, as that page had it.
    const { container } = render(<MonthlyQuestion monthly={asking()} />);
    expect(container.textContent).toBe('');
    expect(sent('PUT')).toEqual([]);
  });

  it('still asks about a later month on the same device', async () => {
    const first = render(<MonthlyQuestion monthly={asking()} />);
    fireEvent.click(screen.getByRole('button', { name: 'I did add it' }));
    await waitFor(() => expect(text()).toContain('A$500 added for December'));
    first.unmount();
    render(<MonthlyQuestion monthly={monthlyNow(goal, SIX, '2027-01-24')!} />);
    expect(text()).toContain('Your A$500 for January');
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
    for (const words of ['The shares you hold today have fallen 3.1% in a month', 'NVDA took off US$820.', 'BHP.AX took off A$960.']) expect(text()).toContain(words);
    expect(text()).not.toContain('Amber starts when');
    // A screen reader is told whether it is open.
    expect(screen.getByRole('button', { name: 'What amber means' }).getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'What amber means' }));
    expect(screen.getByRole('button', { name: 'Close' }).getAttribute('aria-expanded')).toBe('true');
    for (const words of ['Amber starts when your shares lose more than 1% in a month', 'It stays, even when the loss gets smaller', 'Each share counts only while you held it']) expect(text()).toContain(words);
    // One tap down, what is counted of the shares they sold, and what is not.
    for (const words of ['Shares sold in these months count up to the day they were sold, where Lyra has the sale saved.', 'A sale Lyra could not match to a purchase is left out, and so is a share taken off your holdings by hand.']) expect(text()).toContain(words);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(text()).not.toContain('Amber starts when');
    expect(screen.getByRole('button', { name: 'What amber means' })).toBeTruthy();
  });

  it('what the reader opened is still open when the card is drawn afresh, as when Home changes layout', () => {
    const first = render(<GoalColourNote note={amber} />);
    fireEvent.click(screen.getByRole('button', { name: 'What amber means' }));
    first.unmount();
    // Home at another width draws a new card in place of the old one.
    render(<GoalColourNote note={amber} />);
    expect(screen.getByRole('button', { name: 'Close' }).getAttribute('aria-expanded')).toBe('true');
    expect(text()).toContain('Amber starts when your shares lose more than 1% in a month');
    // Red was never opened, so it is closed.
    cleanup();
    render(<GoalColourNote note={red} />);
    expect(screen.getByRole('button', { name: 'What red means' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('the server draws it closed, whatever was opened in the visit', () => {
    render(<GoalColourNote note={amber} />);
    fireEvent.click(screen.getByRole('button', { name: 'What amber means' }));
    expect(renderToStaticMarkup(<GoalColourNote note={amber} />)).not.toContain('Amber starts when');
  });

  it('red says whose fall it is and that it is the third month in a row, and opens what red means', () => {
    render(<GoalColourNote note={red} />);
    expect(document.querySelector('[data-goal-colour="trouble"]')).toBeTruthy();
    expect(text()).toContain('The shares you hold today fell more than 1% for the third month in a row.');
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
    expect(at('The path says')).toBeLessThan(at('The shares you hold today have fallen 3.1% in a month'));
    expect(at('The shares you hold today have fallen 3.1% in a month')).toBeLessThan(at('Did you add it?'));
  });

  it('keeps the colour as first drawn when the page is read again: none appears, and none goes', () => {
    const drawn = render(card(settled(), amber));
    drawn.rerender(card(settled(), null));
    expect(document.querySelector('[data-goal-colour="caution"]')).toBeTruthy();
    cleanup();
    const plain = render(card(settled(), null));
    plain.rerender(card(settled(), amber));
    expect(document.querySelector('[data-goal-colour]')).toBeNull();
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
    // The page is read again, so the question above, Home and a kept copy of this page show the change.
    expect(refresh).toHaveBeenCalledTimes(1);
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
    const left = { ...SIX[0]!, answer: null, reason: null, answeredOn: null };
    answerWith = (call) => (call.method === 'GET' ? history([left]) : { body: { ok: true } });
    render(<YourMonths monthly={settled()} months={SIX} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear these months' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Clear these months?' }));
    expect(sheet.getByRole('alert').textContent).toContain('Your answers for all 6 months and your reasons go for good.');
    // Said before the press: the one month that stays, and why.
    expect(sheet.getByRole('alert').textContent).toContain('December stays as Not answered, so Lyra does not ask again.');
    expect(sheet.getByRole('alert').textContent).toContain('Your goal and your A$500 a month stay.');
    expect(sent('DELETE')).toEqual([]);
    fireEvent.click(sheet.getByRole('button', { name: 'Keep them' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent('DELETE')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Clear these months' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear these months' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent('DELETE')[0]!.url).toBe('/api/account/goal/deposits');
    // The latest month stays listed, as not answered, so the question does not come back. Every other month is gone.
    const said = screen.getByRole('region', { name: 'What you said' });
    expect(within(said).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['DecemberNot answeredAnswer']);
    expect(said.textContent).not.toContain('Nothing asked yet');
    // Nothing is left to clear, and the page is read again so no kept copy shows the old answers.
    expect(screen.queryByRole('button', { name: 'Clear these months' })).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(text()).toContain('A$500 on the 23rd of each month');
  });

  it('says what a month already answered "double" doubled, not the next amount to come', () => {
    render(<YourMonths monthly={settled()} months={SIX} />);
    fireEvent.click(screen.getByRole('button', { name: /October/ }));
    const sheet = within(screen.getByRole('dialog', { name: 'October' }));
    // Said on 24 Oct, so it doubled November's. January's is the usual A$500.
    expect(sheet.getByText('A$1,000 on 23 Nov')).toBeTruthy();
    expect(sheet.queryByText(/23 Jan/)).toBeNull();
  });

  it('says nothing has been asked yet before the first month, and when Lyra will ask', () => {
    // A goal set this month: nothing has come due since, so nothing is being asked.
    render(<YourMonths monthly={monthlyNow({ ...goal, startDate: '2026-12-01' }, [], '2026-12-20')!} months={[]} />);
    const said = screen.getByRole('region', { name: 'What you said' });
    expect(said.textContent).toContain('Nothing asked yet');
    expect(said.textContent).toContain('Lyra asks the day after 23 Dec.');
    expect(screen.queryByRole('button', { name: 'Clear these months' })).toBeNull();
  });

  it('shows the answer given in the question above once the page is read again', () => {
    const { rerender } = render(<YourMonths monthly={asking()} months={SIX.slice(1)} />);
    // The month being asked about above is listed, as not answered: the list never says nothing is being asked.
    const rows = () => within(screen.getByRole('region', { name: 'What you said' })).getAllByRole('listitem').map((row) => row.textContent);
    // It is answered in the question above, so the list does not offer it a second time.
    expect(rows()[0]).toBe('DecemberNot answered');
    expect(screen.queryByRole('button', { name: 'Answer for December' })).toBeNull();
    rerender(<YourMonths monthly={settled()} months={SIX} />);
    expect(rows()).toHaveLength(6);
    expect(text()).toContain('Had to skip the month · car repairs');
  });

  it('lists the month being asked about for a reader with no month kept yet, and never says nothing was asked beside it', () => {
    render(<YourMonths monthly={monthlyNow(goal, [], TODAY)!} months={[]} />);
    const said = screen.getByRole('region', { name: 'What you said' });
    expect(within(said).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['DecemberNot answered']);
    expect(text()).not.toContain('Nothing asked yet');
    expect(screen.queryByRole('button', { name: 'Clear these months' })).toBeNull();
  });

  it('with a question open, the Clear sheet names the month being asked about, and that is the month kept', async () => {
    const left = { ...SIX[0]!, answer: null, reason: null, answeredOn: null };
    answerWith = (call) => (call.method === 'GET' ? history([left]) : { body: { ok: true } });
    render(<YourMonths monthly={asking()} months={SIX.slice(1)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear these months' }));
    const said = within(screen.getByRole('dialog', { name: 'Clear these months?' })).getByRole('alert').textContent;
    expect(said).toContain('Your answers for all 5 months and your reasons go for good.');
    expect(said).toContain('December stays as Not answered, so Lyra does not ask again.');
    expect(said).not.toContain('November stays');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear these months' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // December is kept as asked first, so the route keeps it and not November.
    expect(calls.filter((call) => call.method !== 'GET').map((call) => [call.method, call.body])).toEqual([['POST', { today: TODAY, month: '2026-12-01' }], ['DELETE', null]]);
    expect(within(screen.getByRole('region', { name: 'What you said' })).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['DecemberNot answeredAnswer']);
  });

  it('clears nothing when the month being asked about could not be kept as asked', async () => {
    answerWith = (call) => (call.method === 'POST' ? { status: 500, body: { ok: false } } : call.method === 'GET' ? history(SIX.slice(1)) : { body: { ok: true } });
    render(<YourMonths monthly={asking()} months={SIX.slice(1)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear these months' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear these months' }));
    await waitFor(() => expect(sent('POST')).toHaveLength(1));
    await waitFor(() => expect(screen.getAllByRole('alert').some((alert) => alert.textContent?.includes('Lyra could not clear your months.'))).toBe(true));
    expect(sent('DELETE')).toEqual([]);
  });

  it('takes the question above down when its month is answered in the list, so no press can write over that answer', async () => {
    const asked = { ...SIX[0]!, answer: null, reason: null, answeredOn: null };
    answerWith = (call) => (call.method === 'GET' ? history([{ ...asked, answer: 'added', answeredOn: TODAY }, ...SIX.slice(1)]) : { body: { ok: true } });
    // The page as it is after the question was counted as asked: the question still up, December kept with no answer.
    render(
      <>
        <MonthlyQuestion monthly={asking()} card />
        <YourMonths monthly={settled()} months={[asked, ...SIX.slice(1)]} />
      </>,
    );
    expect(text()).toContain('Did you add it?');
    fireEvent.click(screen.getByRole('button', { name: 'Answer for December' }));
    const sheet = within(screen.getByRole('dialog', { name: 'December' }));
    fireEvent.click(sheet.getByRole('radio', { name: 'I did add it' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(text()).not.toContain('Did you add it?'));
    expect(document.querySelector('[data-monthly]')).toBeNull();
    expect(sent('PUT').map((call) => call.body)).toEqual([{ today: TODAY, month: '2026-12-01', answer: 'added' }]);
    // A copy of the page the browser kept from before does not ask again either.
    cleanup();
    const { container } = render(<MonthlyQuestion monthly={asking()} />);
    expect(container.textContent).toBe('');
  });

  it('takes the question above down after Clear, since the month that stays is not asked about again', async () => {
    const left = { ...SIX[0]!, answer: null, reason: null, answeredOn: null };
    answerWith = (call) => (call.method === 'GET' ? history([left]) : { body: { ok: true } });
    render(
      <>
        <MonthlyQuestion monthly={asking()} card />
        <YourMonths monthly={asking()} months={SIX.slice(1)} />
      </>,
    );
    expect(text()).toContain('Did you add it?');
    fireEvent.click(screen.getByRole('button', { name: 'Clear these months' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear these months' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(text()).not.toContain('Did you add it?'));
  });

  it('says the months did not load, with nothing in their place and a way to try again', () => {
    render(<MonthsNotLoaded />);
    expect(screen.getByRole('alert').textContent).toContain('Your months did not load.');
    expect(screen.getByRole('alert').textContent).toContain('Nothing is shown in their place.');
    expect(buttons()).toEqual(['Try again']);
    expect(document.querySelector('#months')).toBeTruthy();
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
