// @vitest-environment jsdom
/** Feedback as a public GitHub issue: the reader sees the post first, then gets its number and link, or is told it did not go up. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackWidget } from '@/components/FeedbackWidget';
import { deviceRaised } from '@/lib/feedback/device';
import { gitHubIssueBody } from '@/lib/feedback/issue';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

type Reply = { status?: number; body: object };
const issue = { number: 12, url: 'https://github.com/owner/repo/issues/12', at: '2026-12-21T04:00:00Z' };
let channel: object;
let reply: () => Promise<Reply>;
const posts: Array<Record<string, unknown>> = [];

beforeEach(() => {
  channel = { ok: true, publicRepo: 'owner/repo', privateContact: false };
  reply = async () => ({ body: { ok: true, filed: true, issue, keep: { ...issue, kind: 'bug', title: 'The radar chart is blank' } } });
  window.localStorage.clear();
  posts.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return { ok: true, status: 200, json: async () => channel };
    posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    const { status = 200, body } = await reply();
    return { ok: status < 400, status, json: async () => body };
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const box = () => document.querySelector('textarea') as HTMLTextAreaElement;
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
async function review(words = 'The radar chart is blank') {
  render(<FeedbackWidget open onClose={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Bug' }));
  fireEvent.change(box(), { target: { value: words } });
  fireEvent.click(await screen.findByRole('button', { name: 'See what will be posted' }));
  await screen.findByText('This will be public on GitHub.');
}

describe('before it is posted', () => {
  it('shows the exact title, words, last line and labels, and that anyone can read it, with nothing sent', async () => {
    await review();
    const shown = screen.getByRole('group', { name: 'What will be posted' }).textContent!;
    const sent = gitHubIssueBody('bug', 'The radar chart is blank');
    expect(shown).toBe(`${sent.title}\n\nThe radar chart is blank\n\nSent from the feedback box in the Lyra app.`);
    for (const label of sent.labels) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText('Anyone can read it.')).toBeTruthy();
    expect(posts).toHaveLength(0);
  });

  it('says it becomes public while the reader is still writing', async () => {
    render(<FeedbackWidget open onClose={() => {}} />);
    expect(await screen.findByText('This becomes a public issue on GitHub.')).toBeTruthy();
  });

  it('shows the post first even when Send is pressed before Lyra knows where feedback goes', async () => {
    let answer: (value: object) => void = () => {};
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') posts.push({});
      return new Promise((resolve) => { answer = (value) => resolve({ ok: true, status: 200, json: async () => value }); });
    }));
    render(<FeedbackWidget open onClose={() => {}} />);
    fireEvent.change(box(), { target: { value: 'quick' } });
    press('Send feedback');
    answer(channel);
    expect(await screen.findByText('This will be public on GitHub.')).toBeTruthy();
    expect(posts).toHaveLength(0);
  });

  it('goes back to the words to change them', async () => {
    await review();
    press('Change it');
    expect(box().value).toBe('The radar chart is blank');
  });

  it('asks for an email only where someone would receive it, and never posts it', async () => {
    render(<FeedbackWidget open onClose={() => {}} />);
    await screen.findByRole('button', { name: 'See what will be posted' });
    expect(screen.queryByLabelText(/Email/)).toBeNull();
    cleanup();

    channel = { ok: true, publicRepo: 'owner/repo', privateContact: true };
    render(<FeedbackWidget open onClose={() => {}} />);
    await screen.findByRole('button', { name: 'See what will be posted' });
    fireEvent.change(box(), { target: { value: 'hello' } });
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'me@example.com' } });
    press('See what will be posted');
    expect(await screen.findByText('Your email stays private, for a reply.')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'What will be posted' }).textContent).not.toContain('me@example.com');
  });
});

describe('after posting', () => {
  it('gives the number and a link that opens it, and stays open', async () => {
    await review();
    press('Post on GitHub');
    expect(await screen.findByText('Posted as issue #12.')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Open #12 on GitHub' });
    expect(link.getAttribute('href')).toBe('https://github.com/owner/repo/issues/12');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(posts).toEqual([{ type: 'bug', message: 'The radar chart is blank', email: '', agreedPublic: true }]);
    expect(screen.queryByText(/we got it/i)).toBeNull();
  });

  it('says it did not go up, keeps the words and posts them on the next press', async () => {
    const good = reply;
    reply = async () => ({ status: 502, body: { ok: false, issue: null, error: 'GitHub did not take it, so nothing was posted.' } });
    await review();
    press('Post on GitHub');
    expect(await screen.findByText('GitHub did not take it, so nothing was posted.')).toBeTruthy();
    expect(screen.getByText('Your words are still here.')).toBeTruthy();
    expect(screen.queryByText(/Posted as/)).toBeNull();
    reply = good;
    press('Post on GitHub');
    expect(await screen.findByText('Posted as issue #12.')).toBeTruthy();
    expect(posts.map((body) => body.message)).toEqual(['The radar chart is blank', 'The radar chart is blank']);
  });

  it('keeps the issue on this device for Your feedback, unless the account has it', async () => {
    await review();
    press('Post on GitHub');
    await screen.findByText('Posted as issue #12.');
    expect(deviceRaised()).toEqual([{ ...issue, kind: 'bug', title: 'The radar chart is blank' }]);
    cleanup();
    window.localStorage.clear();

    reply = async () => ({ body: { ok: true, filed: true, issue, keep: null } });
    await review();
    press('Post on GitHub');
    await screen.findByText('Posted as issue #12.');
    expect(deviceRaised()).toEqual([]);
  });

  it.each([
    'Daily feedback limit reached - thank you, please try again tomorrow.',
    'Lyra has posted as many as it can today, so please try again tomorrow.',
  ])('at the limit says which limit, and keeps the words: %s', async (error) => {
    reply = async () => ({ status: 429, body: { ok: false, error } });
    await review();
    press('Post on GitHub');
    expect(await screen.findByText(new RegExp(error.slice(0, 30)))).toBeTruthy();
    press('Change it');
    expect(box().value).toBe('The radar chart is blank');
  });

  it('sends the reader to look first when the connection dropped', async () => {
    reply = async () => { throw new Error('offline'); };
    await review();
    press('Post on GitHub');
    expect(await screen.findByText(/can't tell whether it was posted/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See the list on GitHub' }).getAttribute('href')).toBe('https://github.com/owner/repo/issues');
  });
});

describe('with issues switched off', () => {
  it('sends in one step, as it always has', async () => {
    channel = { ok: true, publicRepo: null, privateContact: false };
    reply = async () => ({ body: { ok: true, filed: true } });
    render(<FeedbackWidget open onClose={() => {}} />);
    expect(screen.getByLabelText(/Email/)).toBeTruthy();
    fireEvent.change(box(), { target: { value: 'a bug' } });
    press('Send feedback');
    await waitFor(() => expect(screen.getByText('Thanks - we got it.')).toBeTruthy());
    expect(posts).toEqual([{ type: 'idea', message: 'a bug', email: '' }]);
    expect(screen.queryByText(/public/i)).toBeNull();
  });
});
