// @vitest-environment jsdom
/** "Your feedback": every issue with its number, its state and its link, and never a state GitHub did not give. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YourFeedbackView } from '@/components/feedback/YourFeedbackView';
import { FEEDBACK_POSTED_EVENT, deviceRaised, feedbackCardDone, keepOnDevice } from '@/lib/feedback/device';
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

const REMOVE = 'Remove from this list';
const rows = () => screen.getAllByRole('link', { name: /#\d+ · / }).map((row) => row.textContent);

describe('Your feedback', () => {
  it('lists the newest first, each with its state, its number, its day and its link', async () => {
    answer = says([BLANK, DARK], { 12: { state: 'open', at: DARK.at }, 9: { state: 'closed', at: BLANK.at } });
    render(<YourFeedbackView issuesOn />);
    expect(await screen.findByText('2 here, 1 open')).toBeTruthy();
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
    expect(screen.getByText('2 here, 0 open')).toBeTruthy();
    expect(screen.getByRole('link', { name: /The chart is blank/ }).getAttribute('href')).toBe(BLANK.url);
    expect(screen.queryByText(/removed|deleted/i)).toBeNull();
  });

  it('gives no state when GitHub could not be read, and keeps the links', async () => {
    answer = says([DARK], {}, null);
    render(<YourFeedbackView issuesOn />);
    expect(await screen.findByText('GitHub could not be read.')).toBeTruthy();
    expect(screen.getByText('1 here')).toBeTruthy();
    expect(rows()).toEqual(['Add a dark chart#12 · 14 Jan']);
    expect(screen.getByRole('link', { name: /Add a dark chart/ })).toBeTruthy();
    expect(screen.queryByText(/Read from GitHub/)).toBeNull();
  });

  it('never calls a list it could not read empty', async () => {
    answer = async () => ({ status: 500, body: { ok: false } });
    render(<YourFeedbackView issuesOn />);
    expect(await screen.findByText('Your list could not be read.')).toBeTruthy();
    expect(screen.queryByText(/Nothing here yet|What should Lyra do next/)).toBeNull();
    answer = says([DARK], { 12: { state: 'open', at: DARK.at } });
    act(() => screen.getByRole('button', { name: 'Try again' }).click());
    expect(await screen.findByText('1 here, 1 open')).toBeTruthy();
    expect(screen.queryByText('Your list could not be read.')).toBeNull();
  });

  it('with nothing sent, says so and offers to send', async () => {
    render(<YourFeedbackView issuesOn />);
    expect(await screen.findByText('What should Lyra do next?')).toBeTruthy();
    expect(screen.getByText('Nothing here yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send feedback' })).toBeTruthy();
  });

  it('promises no number or link where feedback is not posted on GitHub', async () => {
    render(<YourFeedbackView issuesOn={false} />);
    expect(await screen.findByText('What should Lyra do next?')).toBeTruthy();
    expect(screen.queryByText(/number|GitHub|How it works/)).toBeNull();
  });

  it('says how many are on this device only when the account has the rest', async () => {
    keepOnDevice(DARK);
    answer = says([BLANK], {});
    render(<YourFeedbackView issuesOn />);
    expect(await screen.findByText(/^1 kept on this device only, all read from GitHub, /)).toBeTruthy();
  });

  it('adds an issue the reader has just posted', async () => {
    render(<YourFeedbackView issuesOn />);
    await screen.findByText('What should Lyra do next?');
    keepOnDevice(DARK);
    answer = says([], { 12: { state: 'open', at: DARK.at } });
    act(() => { window.dispatchEvent(new Event(FEEDBACK_POSTED_EVENT)); });
    await waitFor(() => expect(screen.getByText('1 here, 1 open')).toBeTruthy());
  });
});

describe('Remove from this list', () => {
  const deleted: unknown[] = [];
  let refuse: boolean;
  let privateContact: boolean;
  const states = { 12: { state: 'open' as const, at: DARK.at }, 9: { state: 'closed' as const, at: BLANK.at } };
  beforeEach(() => {
    deleted.length = 0;
    refuse = false;
    privateContact = true;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      asked.push(url);
      if (init?.method === 'DELETE') {
        deleted.push(JSON.parse(String(init.body)));
        return { ok: !refuse, status: refuse ? 500 : 200, json: async () => ({ ok: !refuse }) };
      }
      if (url === '/api/feedback') return { ok: true, status: 200, json: async () => ({ ok: true, publicRepo: 'owner/repo', privateContact }) };
      const { status, body } = await answer();
      return { ok: status < 400, status, json: async () => body };
    }));
  });
  const ask = async (title: string) => fireEvent.click(await screen.findByRole('button', { name: `${REMOVE}: ${title}` }));
  const sheet = () => screen.getByRole('dialog', { name: 'Remove from this list?' });
  const press = (name: string) => fireEvent.click(within(sheet()).getByRole('button', { name }));

  it('asks first, showing the post and what stays, and Keep it changes nothing', async () => {
    answer = says([DARK, BLANK], states);
    render(<YourFeedbackView issuesOn />);
    await ask(DARK.title);
    for (const words of [DARK.title, 'The post stays on GitHub.', 'Anyone can still read it there.', 'It only leaves your list in Lyra, and Lyra cannot put it back.']) expect(within(sheet()).getByText(words)).toBeTruthy();
    expect(within(sheet()).queryByRole('link', { name: /Add a dark chart/ })).toBeNull();
    const email = await within(sheet()).findByRole('link', { name: 'Email support@vivacityai.com.au' });
    expect(decodeURIComponent(email.getAttribute('href')!)).toBe('mailto:support@vivacityai.com.au?subject=Take down post #12');
    press('Keep it');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect([rows().length, deleted.length]).toEqual([2, 0]);
  });

  it("takes an account's post off the account, then counts what is left and links to the post", async () => {
    answer = says([DARK, BLANK], states);
    render(<YourFeedbackView issuesOn />);
    await ask(DARK.title);
    press(REMOVE);
    expect(await screen.findByText('Removed from this list.')).toBeTruthy();
    expect(deleted).toEqual([{ url: DARK.url }]);
    expect(screen.getByText('1 here, 0 open')).toBeTruthy();
    expect(rows()).toEqual(['The chart is blankClosed · #9 · 9 Jan']);
    expect(screen.getByText('#12 is still on GitHub.')).toBeTruthy();
    const open = screen.getByRole('link', { name: 'Open #12' });
    expect([open.getAttribute('href'), open.getAttribute('target')]).toEqual([DARK.url, '_blank']);
    expect(document.activeElement?.contains(screen.getByText('Removed from this list.'))).toBe(true);
  });

  it('keeps the row and says so when it could not be removed, and a second try can work', async () => {
    refuse = true;
    answer = says([DARK], states);
    render(<YourFeedbackView issuesOn />);
    await ask(DARK.title);
    press(REMOVE);
    expect(await screen.findByText('Lyra could not remove it.')).toBeTruthy();
    expect(screen.getByText('It is still in your list.')).toBeTruthy();
    expect(screen.getByRole('button', { name: `${REMOVE}: ${DARK.title}` })).toBeTruthy();
    refuse = false;
    press(REMOVE);
    expect(await screen.findByText('Removed from this list.')).toBeTruthy();
  });

  it('takes a post this device kept off the device alone, while GitHub cannot be read, and the last one leaves the empty page', async () => {
    keepOnDevice(DARK);
    answer = says([], {}, null);
    const page = render(<YourFeedbackView issuesOn />);
    await screen.findByText('GitHub could not be read.');
    await ask(DARK.title);
    press(REMOVE);
    expect(await screen.findByText('Nothing here yet')).toBeTruthy();
    expect(screen.getByText('What should Lyra do next?')).toBeTruthy();
    expect(deleted).toEqual([]);
    expect(deviceRaised()).toEqual([]);
    // They have posted before, so Home's "Lyra is in beta" card stays away.
    expect(feedbackCardDone()).toBe(true);
    page.unmount();
    render(<YourFeedbackView issuesOn />);
    expect(await screen.findByText('Nothing here yet')).toBeTruthy();
  });

  it('says it failed when the browser will not store the change', async () => {
    keepOnDevice(DARK);
    render(<YourFeedbackView issuesOn />);
    await ask(DARK.title);
    const blocked = vi.spyOn(Object.getPrototypeOf(window.localStorage) as Storage, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    press(REMOVE);
    expect(await screen.findByText('Lyra could not remove it.')).toBeTruthy();
    blocked.mockRestore();
    expect(deviceRaised()).toHaveLength(1);
  });

  it('claims nothing about a post GitHub cannot find, before or after', async () => {
    privateContact = false;
    answer = says([BLANK], { 9: { state: 'missing', at: null } });
    render(<YourFeedbackView issuesOn />);
    await ask(BLANK.title);
    expect(within(sheet()).getByText('Nothing on GitHub changes.')).toBeTruthy();
    expect(within(sheet()).queryByText(/stays on GitHub|still read it|taken down/)).toBeNull();
    press(REMOVE);
    expect(await screen.findByText('Removed from this list.')).toBeTruthy();
    expect(screen.queryByText(/still on GitHub/)).toBeNull();
  });

  it('does not bring a removed post back when an answer asked for earlier lands late', async () => {
    answer = says([DARK, BLANK], states);
    render(<YourFeedbackView issuesOn />);
    await screen.findByText('2 here, 1 open');
    let land: (value: Awaited<ReturnType<typeof answer>>) => void = () => {};
    const late = await answer();
    answer = () => new Promise((resolve) => { land = resolve; });
    act(() => { window.dispatchEvent(new Event(FEEDBACK_POSTED_EVENT)); });
    await ask(DARK.title);
    press(REMOVE);
    await screen.findByText('Removed from this list.');
    await act(async () => land(late));
    expect(rows()).toHaveLength(1);
  });
});
