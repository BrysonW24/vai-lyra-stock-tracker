// @vitest-environment jsdom
/** The feedback sheet: the exact public post builds as it is written, then its number and link, or why it did not go up. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackWidget } from '@/components/FeedbackWidget';
import { SendFeedback } from '@/components/feedback/SendFeedback';
import { deviceRaised } from '@/lib/feedback/device';
import { forgetDraft, readDraft } from '@/lib/feedback/draft';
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
  forgetDraft();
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
const card = () => screen.getByRole('group', { name: 'What goes on GitHub' });
const type = (words: string) => fireEvent.change(box(), { target: { value: words } });
const sheet = (open: boolean) => <FeedbackWidget open={open} onClose={() => {}} />;
async function write(words = 'The radar chart is blank') {
  const page = render(sheet(true));
  fireEvent.click(screen.getByRole('radio', { name: 'Bug' }));
  type(words);
  await screen.findByRole('button', { name: 'Post it on GitHub' });
  return page;
}

describe('before it is posted', () => {
  it('shows the exact title, words, last line and labels as they are typed, and that it is public, with nothing sent', async () => {
    await write('The chart is blank. I tapped 1M.');
    const sent = gitHubIssueBody('bug', 'The chart is blank. I tapped 1M.');
    expect(sent.title).toBe('\u{1F41E} Bug: The chart is blank');
    expect(card().textContent).toBe(`${sent.title}I tapped 1M.Sent from the feedback box in the Lyra app.${sent.labels.join('')}`);
    type('The chart is red.');
    expect(card().textContent).toContain('Bug: The chart is redSent from');
    expect(screen.getByText('Public on GitHub, and it stays there.')).toBeTruthy();
    expect(screen.getByText('Lyra does not add your name.')).toBeTruthy();
    expect(posts).toHaveLength(0);
  });

  it('waits for words, and says so', async () => {
    render(sheet(true));
    const post = await screen.findByRole('button', { name: 'Post it on GitHub' });
    expect(post.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(post.getAttribute('aria-describedby')!)!.textContent).toBe('Write something to post it.');
    expect(card().textContent).toBe('Your words show here first.');
    fireEvent.click(post);
    expect(posts).toHaveLength(0);
  });

  it('says when the box is full, because a longer paste is cut', async () => {
    render(sheet(true));
    await screen.findByRole('button', { name: 'Post it on GitHub' });
    const note = () => document.getElementById(box().getAttribute('aria-describedby') ?? '')?.textContent ?? null;
    type('a'.repeat(3999));
    expect(note()).toBeNull();
    type('a'.repeat(4000));
    expect(note()).toBe('The box is full at 4,000 characters, and anything past that is left out.');
    expect(box().maxLength).toBe(4000);
  });

  it.each(['Escape', 'a tap outside'])('keeps the draft and its kind when %s closes the sheet', async (how) => {
    render(<SendFeedback />);
    const start = () => fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    start();
    fireEvent.click(screen.getByRole('radio', { name: 'Bug' }));
    type('The radar chart is blank');
    // The first Close is the page behind the sheet, the second the X.
    if (how === 'Escape') fireEvent.keyDown(box(), { key: 'Escape' });
    else fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    start();
    expect(box().value).toBe('The radar chart is blank');
    expect(screen.getByRole('radio', { name: 'Bug' }).getAttribute('aria-checked')).toBe('true');
    expect(posts).toHaveLength(0);
  });

  it('keeps the draft on the way to another page, whose sheet is its own, and lets it go once it is posted', async () => {
    const page = await write();
    page.unmount();
    const next = render(sheet(true));
    expect(box().value).toBe('The radar chart is blank');
    fireEvent.click(await screen.findByRole('button', { name: 'Post it on GitHub' }));
    await screen.findByText('#12');
    expect(posts).toMatchObject([{ type: 'bug', message: 'The radar chart is blank' }]);
    next.unmount();
    render(sheet(true));
    expect(box().value).toBe('');
  });

  // Your feedback has its own Send feedback, and the menu has another: two boxes on one page.
  const two = (first: boolean, second: boolean) => (
    <>
      <FeedbackWidget open={first} onClose={() => {}} />
      <FeedbackWidget open={second} onClose={() => {}} />
    </>
  );

  async function postFromTheSecond() {
    const page = render(two(true, false));
    fireEvent.click(screen.getByRole('radio', { name: 'Bug' }));
    type('The radar chart is blank');
    page.rerender(two(false, false));
    page.rerender(two(false, true));
    expect(box().value).toBe('The radar chart is blank');
    fireEvent.click(await screen.findByRole('button', { name: 'Post it on GitHub' }));
    return page;
  }

  it('empties the first box on a page once its words are posted from the second', async () => {
    const page = await postFromTheSecond();
    await screen.findByText('#12');
    page.rerender(two(false, false));
    page.rerender(two(true, false));
    expect(box().value).toBe('');
    press('Post it on GitHub');
    expect(posts).toHaveLength(1);
  });

  it('keeps the words of a post that may be up in the box that sent it, and offers them in no other', async () => {
    reply = async () => { throw new Error('offline'); };
    const page = await postFromTheSecond();
    await screen.findByText('GitHub did not answer.');
    page.rerender(two(false, false));
    page.rerender(two(true, false));
    expect(box().value).toBe('');
    page.rerender(two(false, false));
    page.rerender(two(false, true));
    expect(box().value).toBe('The radar chart is blank');
    expect(screen.getByText('GitHub did not answer.')).toBeTruthy();
    expect(posts).toHaveLength(1);
  });

  it.each([
    ['GitHub did not take it.', { status: 502, body: { ok: false, issue: null } }],
    ['GitHub did not answer.', { status: 502, body: { ok: false, issue: null, unsure: true } }],
    ['That is 20 today.', { status: 429, body: { ok: false, limit: 'day' } }],
  ] as Array<[string, Reply]>)('puts focus on the warning after a post fails: %s', async (headline, says) => {
    reply = async () => says;
    await write();
    screen.getByRole('button', { name: 'Post it on GitHub' }).focus();
    press('Post it on GitHub');
    const warning = await screen.findByText(headline);
    // Focus moves just after the warning is drawn.
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    expect(document.activeElement?.contains(warning)).toBe(true);
    expect(document.activeElement?.querySelector('button, textarea')).toBeNull();
  });

  it('offers another page the same words only once GitHub has said no, never while a post may be going up', async () => {
    let answer: (value: Reply) => void = () => {};
    reply = () => new Promise((resolve) => { answer = resolve; });
    await write();
    press('Post it on GitHub');
    await screen.findByText('This can take ten seconds.');
    cleanup();
    const next = render(sheet(true));
    expect(box().value).toBe('');
    next.unmount();
    answer({ status: 502, body: { ok: false, issue: null } });
    await waitFor(() => expect(readDraft()).toEqual({ type: 'bug', message: 'The radar chart is blank' }));
    render(sheet(true));
    expect(box().value).toBe('The radar chart is blank');
  });

  it('is a wide sheet only while there is a post to draw beside the words, and the box being typed in never changes', async () => {
    reply = async () => ({ status: 502, body: { ok: false, issue: null } });
    render(sheet(true));
    const wide = () => screen.getByRole('dialog', { name: 'Send feedback' }).innerHTML.includes('md:grid-cols-2');
    const same = box();
    expect(wide()).toBe(false);
    type('The chart is blank');
    await screen.findByRole('button', { name: 'Post it on GitHub' });
    expect(wide()).toBe(true);
    press('Post it on GitHub');
    await screen.findByText('GitHub did not take it.');
    expect(wide()).toBe(false);
    type('The chart is red');
    expect(wide()).toBe(true);
    expect(box()).toBe(same);
  });

  it('shows the post first even when Send is pressed before Lyra knows where feedback goes', async () => {
    let answer: (value: object) => void = () => {};
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') posts.push({});
      return new Promise((resolve) => { answer = (value) => resolve({ ok: true, status: 200, json: async () => value }); });
    }));
    render(sheet(true));
    type('quick');
    press('Send feedback');
    answer(channel);
    expect(await screen.findByRole('button', { name: 'Post it on GitHub' })).toBeTruthy();
    expect(card().textContent).toContain('Idea: quick');
    expect(posts).toHaveLength(0);
  });

  it('asks for an email only where someone can read it, and never shows it in the post', async () => {
    await write();
    expect(screen.queryByText(/email/i)).toBeNull();
    cleanup();
    channel = { ...channel, privateContact: true };
    await write();
    press('Add an email for a reply (not posted)');
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'me@example.com' } });
    expect(card().textContent).not.toContain('me@example.com');
    press('Post it on GitHub');
    await screen.findByText('#12');
    expect(posts[0]).toEqual({ type: 'bug', message: 'The radar chart is blank', email: 'me@example.com', agreedPublic: true });
  });
});

describe('after posting', () => {
  it('gives the number, the state and the link, and stays open', async () => {
    await write();
    press('Post it on GitHub');
    expect(await screen.findByText('#12')).toBeTruthy();
    const sheet = screen.getByRole('dialog', { name: 'Posted' });
    expect(within(sheet).getByText('Bug')).toBeTruthy();
    expect(within(sheet).getByText('The radar chart is blank')).toBeTruthy();
    // Where it stands, in the three things GitHub can say.
    expect(within(sheet).getAllByRole('listitem').map((step) => step.textContent)).toEqual(['Posted', 'Open now', 'Closed']);
    expect(within(sheet).getByText('Open now').getAttribute('aria-current')).toBe('step');
    expect(within(sheet).getByRole('button', { name: 'Done' })).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Open on GitHub' });
    expect([link.getAttribute('href'), link.getAttribute('target')]).toEqual([issue.url, '_blank']);
    expect(screen.getByRole('link', { name: 'Your feedback' }).getAttribute('href')).toBe('/feedback');
    expect(posts).toEqual([{ type: 'bug', message: 'The radar chart is blank', email: '', agreedPublic: true }]);
  });

  it('keeps the issue on this device for Your feedback, unless the account has it', async () => {
    await write();
    press('Post it on GitHub');
    await screen.findByText('#12');
    expect(deviceRaised()).toEqual([{ ...issue, kind: 'bug', title: 'The radar chart is blank' }]);
    cleanup();
    window.localStorage.clear();

    reply = async () => ({ body: { ok: true, filed: true, issue, keep: null } });
    await write();
    press('Post it on GitHub');
    await screen.findByText('#12');
    expect(deviceRaised()).toEqual([]);
  });

  it('says when GitHub did not take it, keeps the words, and posts them on a second try or by email', async () => {
    const posted = reply;
    reply = async () => ({ status: 502, body: { ok: false, filed: false, issue: null, unsure: false } });
    await write();
    press('Post it on GitHub');
    expect(await screen.findByText('GitHub did not take it.')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Nothing was posted.');
    expect(box().value).toBe('The radar chart is blank');
    expect(screen.getByRole('link', { name: 'Email it instead' }).getAttribute('href')).toContain('body=The%20radar%20chart%20is%20blank');
    reply = posted;
    press('Try again');
    expect(await screen.findByText('#12')).toBeTruthy();
  });

  it.each([
    ['minute', 'That is five in a minute.', 'Post it in a minute.'],
    ['day', 'That is 20 today.', 'Post it tomorrow.'],
    ['everyone', 'Lyra has posted as many as it can today.', 'Post it tomorrow.'],
  ])('at the %s limit says so and keeps the words', async (limit, headline, when) => {
    reply = async () => ({ status: 429, body: { ok: false, limit } });
    await write();
    press('Post it on GitHub');
    expect(await screen.findByText(headline)).toBeTruthy();
    expect(screen.getByText(new RegExp(when))).toBeTruthy();
    expect(box().value).toBe('The radar chart is blank');
  });

  it('cannot tell when the connection dropped: it sends the reader to look first, and says so again after a close', async () => {
    reply = async () => { throw new Error('offline'); };
    const page = await write();
    press('Post it on GitHub');
    expect(await screen.findByText('GitHub did not answer.')).toBeTruthy();
    // Focus is on the warning, which is what scrolls it into view above "Post it again". It moves just after the warning is drawn.
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    expect(document.activeElement?.contains(screen.getByText('GitHub did not answer.'))).toBe(true);
    expect(screen.getByRole('link', { name: 'See the list on GitHub' }).getAttribute('href')).toBe('https://github.com/owner/repo/issues');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    page.rerender(sheet(false));
    page.rerender(sheet(true));
    expect(screen.getByText('GitHub did not answer.')).toBeTruthy();
    // Changed words are shown as they would be posted before they can be.
    box().focus();
    type('The radar chart is red');
    expect(card().textContent).toContain('Bug: The radar chart is red');
    expect(screen.getByText('GitHub did not answer.')).toBeTruthy();
    // Typing is never interrupted by it.
    expect(document.activeElement).toBe(box());
  });

  it('holds the words while it posts, so closing and opening the sheet can neither lose new ones nor post twice', async () => {
    let answer: (value: Reply) => void = () => {};
    reply = () => new Promise((resolve) => { answer = resolve; });
    const page = await write();
    press('Post it on GitHub');
    await screen.findByText('This can take ten seconds.');
    page.rerender(sheet(false));
    page.rerender(sheet(true));
    expect(box().readOnly).toBe(true);
    press('Posting');
    expect(posts).toHaveLength(1);
    answer({ body: { ok: true, filed: true, issue, keep: null } });
    expect(await screen.findByText('#12')).toBeTruthy();
  });
});

describe('where issues are switched off', () => {
  it('says nothing about GitHub and sends privately', async () => {
    channel = { ok: true, publicRepo: null, privateContact: true };
    reply = async () => ({ body: { ok: true, filed: true, url: null, issue: null } });
    const page = render(sheet(true));
    type('a thought');
    press('Send feedback');
    await waitFor(() => expect(screen.getByText('Thanks - we got it.')).toBeTruthy());
    expect(page.container.textContent).not.toContain('GitHub');
    expect(posts).toEqual([{ type: 'idea', message: 'a thought', email: '' }]);
  });
});
