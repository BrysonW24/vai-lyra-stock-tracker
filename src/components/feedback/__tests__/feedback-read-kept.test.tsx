// @vitest-environment jsdom
/** A public post waits for the one check of the reader's own tickers, and uses it only for the sign-in it belongs to. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useLayoutEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackWidget } from '@/components/FeedbackWidget';
import { AskFeedback, type FeedbackDraft } from '@/components/feedback/AskFeedback';
import { forgetDraft } from '@/lib/feedback/draft';
import { forgetAccount, rememberAccount } from '@/lib/feedback/own';
import { MARK } from '@/lib/feedback/personal';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

let session: object | null;
/** What the sign-in check answers. */
let check: () => Promise<{ data: { session: object | null }; error: null }>;
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { getSession: () => check() } }),
}));

const person = (id: string) => ({ user: { id } });
const issue = { number: 12, url: 'https://github.com/owner/repo/issues/12', at: '2026-12-21T04:00:00Z' };
/** One for each read of the reader's tickers, held until the test answers it. */
const reads: Array<(answer: Response) => void> = [];
const posts: Array<{ message: string }> = [];

beforeEach(() => {
  forgetAccount();
  forgetDraft();
  session = person('u1');
  check = async () => ({ data: { session }, error: null });
  reads.length = 0;
  posts.length = 0;
  window.localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/feedback/own') return new Promise<Response>((resolve) => reads.push(resolve));
    if (init?.method !== 'POST') return Response.json({ ok: true, publicRepo: 'owner/repo', privateContact: false });
    posts.push(JSON.parse(String(init.body)) as { message: string });
    return Response.json({ ok: true, filed: true, issue, keep: null });
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Ask's card. `atOnce` presses Post it as the card is drawn. */
function Card({ atOnce = false }: { atOnce?: boolean }) {
  const [draft, setDraft] = useState<FeedbackDraft>({ type: 'bug', message: 'the NVDA page is blank', repo: 'owner/repo', status: 'proposed' });
  useLayoutEffect(() => {
    if (atOnce) screen.getByRole('button', { name: 'Post it' }).click();
  }, [atOnce]);
  return <AskFeedback draft={draft} main onChange={setDraft} onDismiss={() => {}} onChangeWords={() => {}} />;
}

const button = (name: string) => screen.queryByRole('button', { name });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const words = () => screen.getByRole('group', { name: 'What goes on GitHub' }).textContent;
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
/** Answers the newest read once every read that is going to start has started. */
async function answer(body: object, status = 200) {
  await waitFor(() => expect(reads.length).toBeGreaterThan(0));
  await settle();
  reads[reads.length - 1](Response.json(body, { status }));
  await settle();
}

describe('one check serves the card and its button', () => {
  it('sends nothing when the read fails, says so, and gives the button back', async () => {
    render(<Card atOnce />);
    await waitFor(() => expect(button('Posting')).toBeTruthy());
    await answer({ ok: false }, 500);
    expect(button('Posting')).toBeNull();
    expect(button('Try again')).toBeTruthy();
    expect(screen.getByText('Nothing was posted.')).toBeTruthy();
    expect(posts).toEqual([]);
    expect(reads).toHaveLength(1);
  });

  it("shows the post without the reader's ticker when the read succeeds, and sends only that", async () => {
    render(<Card atOnce />);
    await answer({ ok: true, own: ['NVDA'] });
    expect(posts).toEqual([]);
    expect(words()).toContain(`${MARK.ticker} page is blank`);
    press('Post it');
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].message).toContain(`${MARK.ticker} page is blank`);
    expect(posts[0].message).not.toContain('NVDA');
    expect(reads).toHaveLength(1);
  });
});

describe('a sign-in check that gives no answer', () => {
  it.each([
    ['before the read', false],
    ['after a good read', true],
  ])('ends in five seconds with nothing posted and the button back: %s', async (_when, readFirst) => {
    if (!readFirst) {
      check = () => new Promise(() => {});
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    }
    render(<Card />);
    if (readFirst) {
      await answer({ ok: true, own: [] });
      check = () => new Promise(() => {});
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    }
    press('Post it');
    await act(async () => { await vi.advanceTimersByTimeAsync(4_900); });
    expect(button('Posting')).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(button('Posting')).toBeNull();
    expect(button('Try again')).toBeTruthy();
    expect(screen.getByText('Nothing was posted.')).toBeTruthy();
    expect(posts).toEqual([]);
  });
});

describe('a check that belongs to an earlier sign-in', () => {
  const changes: Array<[string, () => void]> = [
    ['another account', () => { session = person('u2'); }],
    ['no account', () => { session = null; forgetAccount(); }],
    ['an ended sign-in', () => { session = null; }],
  ];

  it.each(changes)('is not used by a waiting button: %s', async (_what, change) => {
    render(<Card />);
    press('Post it');
    await waitFor(() => expect(reads).toHaveLength(1));
    change();
    await answer({ ok: true, own: [] });
    expect(posts).toEqual([]);
    expect(button('Posting')).toBeNull();
    expect(screen.getByText('Nothing was posted.')).toBeTruthy();
  });

  it.each(changes)('is not used by a later press: %s', async (_what, change) => {
    render(<Card />);
    await answer({ ok: true, own: [] });
    change();
    press('Post it');
    expect(await screen.findByText('Nothing was posted.')).toBeTruthy();
    expect(posts).toEqual([]);
  });

  it("is not used when it was a guest's and a sign-in has ended since", async () => {
    session = null;
    render(<Card />);
    await settle();
    session = person('u1');
    rememberAccount();
    await settle();
    session = null;
    press('Post it');
    expect(await screen.findByText('Nothing was posted.')).toBeTruthy();
    expect(posts).toEqual([]);
  });

  it('is followed by a new check on the next press', async () => {
    render(<Card />);
    await answer({ ok: true, own: [] });
    session = person('u2');
    press('Post it');
    await screen.findByText('Nothing was posted.');
    press('Try again');
    await waitFor(() => expect(reads).toHaveLength(2));
    await answer({ ok: true, own: ['NVDA'] });
    expect(posts).toEqual([]);
    press('Post it');
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].message).not.toContain('NVDA');
  });

  it('is not used by the feedback box either', async () => {
    render(<FeedbackWidget open onClose={() => {}} />);
    fireEvent.change(document.querySelector('textarea') as HTMLTextAreaElement, { target: { value: 'The NVDA page is blank' } });
    await screen.findByRole('button', { name: 'Post it on GitHub' });
    press('Post it on GitHub');
    await waitFor(() => expect(reads).toHaveLength(1));
    session = person('u2');
    await answer({ ok: true, own: [] });
    expect(posts).toEqual([]);
    expect(screen.getByText('Nothing was posted.')).toBeTruthy();
  });
});
