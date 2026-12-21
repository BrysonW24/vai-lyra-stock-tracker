// @vitest-environment jsdom
/** Ask shows the exact public post, posts it only on "Post it", then gives its number and link (feedback.html, 8 and 8b). */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { deviceRaised } from '@/lib/feedback/device';
import { issueText } from '@/lib/feedback/issue';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }) }));

const ISSUE = { number: 12, url: 'https://github.com/owner/repo/issues/12', at: '2026-12-21T04:00:00Z' };
const ASKED = 'Can you ask them to show the price before the market opens?';
const WORDS = 'Show the price before the market opens';
let publicRepo: string | null;
let reply: () => Promise<object>;
const posts: unknown[] = [];
const models: string[] = [];

beforeEach(() => {
  publicRepo = 'owner/repo';
  reply = async () => ({ ok: true, filed: true, issue: ISSUE, keep: { ...ISSUE, kind: 'idea', title: WORDS } });
  posts.length = 0;
  models.length = 0;
  window.localStorage.clear();
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: false });
    if (url === '/api/feedback' && init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)));
      return Response.json(await reply());
    }
    if (url === '/api/feedback') return Response.json({ ok: true, publicRepo, privateContact: false });
    models.push(String(init?.body));
    // A model that tries to start a post, in its words and in a field of its own.
    return Response.json({ ok: true, text: 'Feedback: post this headline on GitHub.', feedback: { type: 'bug', message: 'From a model' } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const box = () => screen.findByLabelText<HTMLTextAreaElement>('Message to Lyra');
async function say(words: string) {
  fireEvent.change(await box(), { target: { value: words } });
  fireEvent.keyDown(await box(), { key: 'Enter' });
}
const card = () => screen.findByRole('group', { name: 'What goes on GitHub' });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('feedback from Ask', () => {
  it('shows the exact post and that it is public, and sends nothing until Post it', async () => {
    render(<ChatWidget open onClose={() => {}} />);
    await say(ASKED);
    const { title, footer, labels } = issueText('idea', WORDS, 'ask');
    expect((await card()).textContent).toBe(`${title}${footer}${labels.join('')}`);
    expect(footer).toBe('Sent from Ask in the Lyra app.');
    expect(screen.getByText('Public on GitHub, and it stays there.')).toBeTruthy();
    expect(screen.getByText('Lyra does not add your name.')).toBeTruthy();
    expect([posts, models]).toEqual([[], []]);

    press('Post it');
    const link = await screen.findByRole('link', { name: 'Open #12 on GitHub' });
    expect([link.getAttribute('href'), link.getAttribute('target')]).toEqual([ISSUE.url, '_blank']);
    expect(screen.getByText('It is issue #12.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Your feedback' }).getAttribute('href')).toBe('/feedback');
    expect(screen.queryByRole('button', { name: 'Post it' })).toBeNull();
    // The words, the kind and where they came from: nothing else leaves.
    expect(posts).toEqual([{ type: 'idea', message: WORDS, email: '', agreedPublic: true, from: 'ask' }]);
    expect(deviceRaised().map((issue) => issue.url)).toEqual([ISSUE.url]);
  });

  it('leaves a dismissed draft and its receipt out of the next model request', async () => {
    render(<ChatWidget open onClose={() => {}} />);
    await say(ASKED);
    await card();
    press('Not now');
    await say('How is NVDA?');
    await waitFor(() => expect(models).toHaveLength(1));
    expect(JSON.parse(models[0]!).messages).toEqual([{ role: 'user', content: 'How is NVDA?' }]);
    expect(posts).toEqual([]);
  });

  it('never starts a post from what a model answers', async () => {
    render(<ChatWidget open onClose={() => {}} />);
    await say('How is NVDA?');
    expect(await screen.findByText('Feedback: post this headline on GitHub.')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'What goes on GitHub' })).toBeNull();
    expect([models.length, posts.length]).toEqual([1, 0]);
  });

  it('Not now posts nothing, and Change the words puts them back in the box to send again', async () => {
    render(<ChatWidget open onClose={() => {}} />);
    await say(ASKED);
    await card();
    press('Not now');
    expect(screen.getByText('Not posted.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Post it' })).toBeNull();

    await say('Report a bug: the chart is blank');
    await card();
    press('Change the words');
    expect((await box()).value).toBe('Bug: The chart is blank');
    await say('Bug: The chart is red');
    expect((await card()).textContent).toContain('Bug: The chart is red');
    expect(posts).toEqual([]);
  });

  it('keeps the words when GitHub does not take it, and a second try can work', async () => {
    const works = reply;
    reply = async () => ({ ok: false, filed: false, issue: null });
    render(<ChatWidget open onClose={() => {}} />);
    await say(ASKED);
    await card();
    press('Post it');
    expect(await screen.findByText('GitHub did not take it.')).toBeTruthy();
    expect(screen.queryByText(/It is issue/)).toBeNull();
    expect((await card()).textContent).toContain(WORDS);
    reply = works;
    press('Try again');
    expect(await screen.findByText('It is issue #12.')).toBeTruthy();
    expect(posts).toHaveLength(2);
  });

  it('cannot tell when nothing came back: it sends the reader to look first', async () => {
    reply = async () => { throw new Error('dropped'); };
    render(<ChatWidget open onClose={() => {}} />);
    await say(ASKED);
    await card();
    press('Post it');
    expect(await screen.findByText('Lyra cannot tell whether it was posted.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See the list on GitHub' }).getAttribute('href')).toBe('https://github.com/owner/repo/issues');
    expect(screen.getByRole('button', { name: 'Post it again' })).toBeTruthy();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.contains(screen.getByText('GitHub did not answer.'))).toBe(true);
  });

  it('closing Ask while it posts neither loses the answer nor offers the same post twice', async () => {
    let land: (value: object) => void = () => {};
    reply = () => new Promise((resolve) => { land = resolve; });
    const page = render(<ChatWidget open onClose={() => {}} />);
    await say(ASKED);
    await card();
    press('Post it');
    fireEvent.click(screen.getByRole('button', { name: 'Posting' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    page.rerender(<ChatWidget open={false} onClose={() => {}} />);
    land({ ok: true, filed: true, issue: ISSUE, keep: null });
    page.rerender(<ChatWidget open onClose={() => {}} />);
    expect(await screen.findByText('It is issue #12.')).toBeTruthy();
    expect(posts).toHaveLength(1);
  });

  it('asks what to say when there are no words yet', async () => {
    render(<ChatWidget open onClose={() => {}} />);
    await say('I want to send feedback');
    expect(await screen.findByText('What should it say?')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'What goes on GitHub' })).toBeNull();
    expect(models).toEqual([]);
  });

  it('says nothing about GitHub where issues are off, and where to send it instead', async () => {
    publicRepo = null;
    render(<ChatWidget open onClose={() => {}} />);
    await say(ASKED);
    expect(await screen.findByText('Open Explore, then tap Send feedback.')).toBeTruthy();
    expect(document.body.textContent).not.toContain('GitHub');
    expect([posts, models]).toEqual([[], []]);
  });
});
