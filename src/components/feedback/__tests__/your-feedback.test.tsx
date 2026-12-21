// @vitest-environment jsdom
/** "Your feedback": every issue with its number, its state and its link, and never a state GitHub did not give. */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YourFeedbackView } from '@/components/feedback/YourFeedbackView';
import { FEEDBACK_POSTED_EVENT, keepOnDevice } from '@/lib/feedback/device';
import type { MineAnswer, RaisedIssue } from '@/lib/feedback/raised';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, back: () => {} }), usePathname: () => '/feedback', useSearchParams: () => new URLSearchParams() }));

const year = new Date().getFullYear();
const issue = (number: number, title: string, day: number, kind: RaisedIssue['kind'] = 'idea'): RaisedIssue => ({
  number, title, kind, url: `https://github.com/owner/repo/issues/${number}`, at: `${year}-01-${String(day).padStart(2, '0')}T02:00:00Z`,
});
const DARK = issue(12, 'Add a dark chart', 14);
const BLANK = issue(9, 'The chart is blank', 9, 'bug');
let answer: () => Promise<{ status: number; body: MineAnswer | { ok: false } }>;
const asked: string[] = [];

const says = (raised: RaisedIssue[], states: MineAnswer['states'], readAt: string | null = `${year}-01-20T04:20:00Z`) => async () => ({ status: 200, body: { ok: true as const, raised, states, readAt } });

beforeEach(() => {
  window.localStorage.clear();
  asked.length = 0;
  answer = says([], {});
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    asked.push(url);
    const { status, body } = await answer();
    return { ok: status < 400, status, json: async () => body };
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const rows = () => screen.getAllByRole('listitem').map((row) => row.textContent);

describe('Your feedback', () => {
  it('lists the newest first, each with its state, its number, its day and its link', async () => {
    answer = says([BLANK, DARK], { 12: { state: 'open', at: DARK.at }, 9: { state: 'closed', at: BLANK.at } });
    render(<YourFeedbackView issuesOn />);
    expect(await screen.findByText('2 sent, 1 open')).toBeTruthy();
    expect(rows()).toEqual(['Add a dark chartOpen · #12 · 14 Jan', 'The chart is blankClosed · #9 · 9 Jan']);
    const link = screen.getByRole('link', { name: /Add a dark chart/ });
    expect([link.getAttribute('href'), link.getAttribute('target')]).toEqual([DARK.url, '_blank']);
    expect(screen.getByText(/^Read from GitHub, /)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/account/how-it-works#feedback');
  });

  it('shows what this device kept at once, asks GitHub about it, and says where it is kept', async () => {
    keepOnDevice(DARK);
    let answered: (value: Awaited<ReturnType<typeof answer>>) => void = () => {};
    answer = () => new Promise((resolve) => { answered = resolve; });
    render(<YourFeedbackView issuesOn />);
    expect(rows()).toEqual(['Add a dark chart#12 · 14 Jan']);
    expect(screen.queryByText(/GitHub/)).toBeNull();
    expect(asked).toEqual(['/api/feedback/mine?numbers=12']);
    await act(async () => answered(await says([], { 12: { state: 'open', at: DARK.at } })()));
    expect(rows()).toEqual(['Add a dark chartOpen · #12 · 14 Jan']);
    expect(screen.getByText(/^Kept on this device, read from GitHub, /)).toBeTruthy();
  });

  it('says closed without being done, and keeps the link of an issue it could not find, claiming no more than that', async () => {
    answer = says([DARK, BLANK], { 12: { state: 'not_planned', at: DARK.at }, 9: { state: 'missing', at: null } });
    render(<YourFeedbackView issuesOn />);
    expect(await screen.findByText('Closed, not planned')).toBeTruthy();
    expect(screen.getByText('Not found on GitHub')).toBeTruthy();
    expect(screen.getByText('2 sent, 0 open')).toBeTruthy();
    expect(screen.getByRole('link', { name: /The chart is blank/ }).getAttribute('href')).toBe(BLANK.url);
    expect(screen.queryByText(/removed|deleted/i)).toBeNull();
  });

  it('gives no state when GitHub could not be read, and keeps the links', async () => {
    answer = says([DARK], {}, null);
    render(<YourFeedbackView issuesOn />);
    expect(await screen.findByText('GitHub could not be read.')).toBeTruthy();
    expect(screen.getByText('1 sent')).toBeTruthy();
    expect(rows()).toEqual(['Add a dark chart#12 · 14 Jan']);
    expect(screen.getByRole('link', { name: /Add a dark chart/ })).toBeTruthy();
    expect(screen.queryByText(/Read from GitHub/)).toBeNull();
  });

  it('never calls a list it could not read empty', async () => {
    answer = async () => ({ status: 500, body: { ok: false } });
    render(<YourFeedbackView issuesOn />);
    expect(await screen.findByText('Your list could not be read.')).toBeTruthy();
    expect(screen.queryByText(/Nothing sent yet|What should Lyra do next/)).toBeNull();
    answer = says([DARK], { 12: { state: 'open', at: DARK.at } });
    act(() => screen.getByRole('button', { name: 'Try again' }).click());
    expect(await screen.findByText('1 sent, 1 open')).toBeTruthy();
    expect(screen.queryByText('Your list could not be read.')).toBeNull();
  });

  it('with nothing sent, says so and offers to send', async () => {
    render(<YourFeedbackView issuesOn />);
    expect(await screen.findByText('What should Lyra do next?')).toBeTruthy();
    expect(screen.getByText('Nothing sent yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send feedback' })).toBeTruthy();
  });

  it('promises no number or link where feedback is not posted on GitHub', async () => {
    render(<YourFeedbackView issuesOn={false} />);
    expect(await screen.findByText('What should Lyra do next?')).toBeTruthy();
    expect(screen.queryByText(/number|GitHub|How it works/)).toBeNull();
  });

  it('adds an issue the reader has just posted', async () => {
    render(<YourFeedbackView issuesOn />);
    await screen.findByText('What should Lyra do next?');
    keepOnDevice(DARK);
    answer = says([], { 12: { state: 'open', at: DARK.at } });
    act(() => { window.dispatchEvent(new Event(FEEDBACK_POSTED_EVENT)); });
    await waitFor(() => expect(screen.getByText('1 sent, 1 open')).toBeTruthy());
  });
});
