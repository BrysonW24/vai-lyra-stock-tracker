/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/goal/set' }));
const { GoalSetup } = await import('../GoalSetup');

const text = () => document.body.textContent ?? '';
const answer = vi.fn();
beforeEach(() => {
  push.mockReset();
  answer.mockReset();
  vi.stubGlobal('fetch', answer);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Set a goal', () => {
  const blank = { kind: 'amount' as const, target: '', by: '', haveNow: '82,000', addMonthly: '' };
  const show = (initial = blank, saved = false) => render(<GoalSetup initial={initial} currency="AUD" today="2026-06-24" additionDay={null} saved={saved} />);
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it('answers as the boxes are filled, and saves the four answers', async () => {
    show();
    expect(text()).toContain('Type a target and a date to see what it needs');
    type('Target', '250,000');
    type('By', 'Jun 2034');
    type('Add each month', '500');
    expect(text()).toContain('10.1% a year');
    expect(text()).toContain('Growth has to add A$120,000');
    answer.mockResolvedValue({ json: async () => ({ ok: true }) });
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/?goal=1#goal'));
    const [url, init] = answer.mock.calls[0]!;
    expect([url, init.method]).toEqual(['/api/account/goal', 'PUT']);
    expect(JSON.parse(init.body)).toMatchObject({ kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, monthlyAddition: 500, startDate: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
  });
  it('offers the six pictures in one row under the answer, and not before there is an answer', () => {
    show();
    expect(screen.queryByRole('link', { name: /^See it in six pictures/ })).toBeNull();
    type('Target', '250,000');
    type('By', 'Jun 2034');
    type('Add each month', '500');
    const row = screen.getByRole('link', { name: /^See it in six pictures/ });
    expect(row.getAttribute('href')).toBe('/goal/pictures');
    expect(row.textContent).toContain('Growth, adding, fees, spread, falls, the long run');
  });
  it('says where the filled Have now is from until the reader types their own', () => {
    const from = 'Share prices: Yahoo Finance, Thu 24 Dec close';
    render(<GoalSetup initial={blank} currency="AUD" today="2026-06-24" additionDay={null} saved={false} haveNowFrom={from} />);
    expect(text()).toContain(from);
    type('Have now', '5,000');
    expect(text()).not.toContain(from);
  });
  it('says a rate as what it would come to', () => {
    show();
    fireEvent.click(screen.getByRole('radio', { name: 'A growth rate' }));
    type('Growth a year', '8%');
    type('By', 'Jun 2034');
    type('Add each month', '500');
    expect(text()).toContain('8% a year would come to');
    expect(text()).toContain('By Jun 2034, if every year matched it');
  });
  it('says a very high rate calmly and fills the boxes from a way to lower it', () => {
    show({ ...blank, target: '1,000,000', by: 'Jun 2031', addMonthly: '500' });
    expect(text()).toContain('a year is very high.');
    fireEvent.click(screen.getByRole('button', { name: /Same date/ }));
    expect((screen.getByLabelText('Target') as HTMLInputElement).value).not.toBe('1,000,000');
    expect(text()).not.toContain('very high');
  });
  it.each([
    ['is refused', () => Promise.resolve(Response.json({ ok: false, error: 'A goal starts today.' }, { status: 400 })), 'That did not save', 'Nothing changed.', 'tell whether'],
    ['breaks off part way', () => Promise.resolve(Response.json({ ok: false }, { status: 500 })), 'No answer came back', 'tell whether that saved', 'Nothing changed'],
    ['gets no answer', () => Promise.reject(new Error('offline')), 'No answer came back', 'tell whether that saved', 'Nothing changed'],
  ])('keeps the answers when a save %s, and never says more than it knows', async (_, reply, headline, says, never) => {
    show({ ...blank, target: '250,000', by: 'Jun 2034' });
    answer.mockImplementation(reply);
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(headline));
    expect(screen.getByRole('alert').textContent).toContain(says);
    expect(screen.getByRole('alert').textContent).not.toContain(never);
    expect((screen.getByLabelText('Target') as HTMLInputElement).value).toBe('250,000');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
  it('gives a way to sign in when the sign-in has ended, and says how long the answers last', async () => {
    show({ ...blank, target: '250,000', by: 'Jun 2034' });
    answer.mockResolvedValue(Response.json({ ok: false, error: 'Sign in to set a goal.' }, { status: 401 }));
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login'));
    expect(text()).toContain('Your answers stay here until you leave this page.');
    expect((screen.getByLabelText('Target') as HTMLInputElement).value).toBe('250,000');
  });
  it('stops waiting for a save that never answers', async () => {
    const limit = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    show({ ...blank, target: '250,000', by: 'Jun 2034' });
    answer.mockImplementation((_url: string, init: RequestInit) => new Promise((_, fail) => init.signal!.addEventListener('abort', () => fail(new Error('timed out')))));
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }));
    limit.abort();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('No answer came back'));
    expect((screen.getByRole('button', { name: 'Try again' }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('sends nothing it cannot read, and names the box once it is left', () => {
    show({ ...blank, target: '250,000' });
    type('By', 'soon');
    expect(text()).not.toContain('Enter a month and year');
    fireEvent.blur(screen.getByLabelText('By'));
    expect(text()).toContain('Enter a month and year, like Jun 2034.');
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }));
    expect(answer).not.toHaveBeenCalled();
  });
  it('clears a saved goal', async () => {
    show({ ...blank, target: '250,000' }, true);
    answer.mockResolvedValue({ json: async () => ({ ok: true }) });
    fireEvent.click(screen.getByRole('button', { name: 'Clear goal' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/?goal=1#goal'));
    expect(answer.mock.calls[0]![1]).toEqual({ method: 'DELETE' });
  });
});
