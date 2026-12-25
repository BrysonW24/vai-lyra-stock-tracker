// @vitest-environment jsdom
/**
 * A sign-in that ends while the page is open, with the real sign-in library and only the network played. The
 * library reports a refused renewal once and deletes the sign-in, or the server clears it on any request; from
 * then on it looks just like a guest's. The reader's tickers were not read, so neither feedback box may post.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountMenu } from '@/components/AccountMenu';
import { AccountHub } from '@/components/account/AccountHub';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { FeedbackWidget } from '@/components/FeedbackWidget';
import { PageOwnerGuard } from '@/components/PageOwnerGuard';
import { forgetOwner } from '@/lib/device-owner';
import { forgetDraft } from '@/lib/feedback/draft';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

const push = vi.hoisted(() => vi.fn());
let pathname = '/';
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push, replace: () => {}, refresh: () => {}, prefetch: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

const COOKIE = 'sb-signin-auth-token';
const OPENED = new Date('2026-12-24T00:00:00Z');
const HOUR = 3_600;
const posts: unknown[] = [];
const renewals: string[] = [];
let run = 0;

/** The sign-in as the library keeps it: good for an hour from when the page opened. */
function signIn() {
  run += 1;
  const at = OPENED.getTime() / 1000;
  const session = { access_token: `access-${run}`, refresh_token: `refresh-${run}`, token_type: 'bearer', expires_in: HOUR, expires_at: at + HOUR, user: { id: 'u1' } };
  document.cookie = `${COOKIE}=base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}; path=/`;
}
const clearSignIn = () => { document.cookie = `${COOKIE}=; path=/; max-age=0`; };
const signedIn = async () => Boolean((await createSupabaseBrowserClient()!.auth.getSession()).data.session);

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://signin.supabase.test');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.setSystemTime(OPENED);
  window.localStorage.clear();
  forgetDraft();
  clearSignIn();
  push.mockClear();
  pathname = '/';
  forgetOwner();
  posts.length = 0;
  renewals.length = 0;
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal('fetch', vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/auth/v1/token')) {
      renewals.push(url);
      return Response.json({ code: 'refresh_token_not_found', message: 'Invalid Refresh Token: Refresh Token Not Found' }, { status: 400 });
    }
    if (url === '/api/feedback/own') return Response.json({ ok: false }, { status: 401 });
    if (url === '/api/feedback' && init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)));
      return Response.json({ ok: true, filed: true, issue: { number: 12, url: 'https://github.com/owner/repo/issues/12', at: '2026-12-24T00:00:00Z' }, keep: null });
    }
    if (url === '/api/feedback') return Response.json({ ok: true, publicRepo: 'owner/repo', privateContact: false });
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: false });
    if (url.includes('/auth/v1/logout')) return new Response(null, { status: 204 });
    return Response.json({ ok: false }, { status: 503 });
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
/** What came of a press. What was sent is checked before any words, so a post that went out fails as one. */
async function sentNothing() {
  await waitFor(() => expect(posts.length > 0 || screen.queryByText('Lyra could not find your sign-in.')).toBeTruthy());
  expect(posts).toEqual([]);
  expect(screen.getByText('Nothing was posted.')).toBeTruthy();
}

/** Each box: open its page, then later draw a post that names a share. */
const sheet = {
  post: 'Post it on GitHub',
  open() {
    const page = render(<FeedbackWidget open={false} onClose={() => {}} />);
    return async () => {
      page.rerender(<FeedbackWidget open onClose={() => {}} />);
      fireEvent.click(screen.getByRole('radio', { name: 'Bug' }));
      fireEvent.change(document.querySelector('textarea') as HTMLTextAreaElement, { target: { value: 'The NVDA page is blank' } });
      await screen.findByRole('button', { name: 'Post it on GitHub' });
    };
  },
};
const ask = {
  post: 'Post it',
  open() {
    render(<ChatWidget open onClose={() => {}} />);
    return async () => {
      const box = await screen.findByLabelText<HTMLTextAreaElement>('Message to Lyra');
      fireEvent.change(box, { target: { value: 'Report a bug: the NVDA page is blank' } });
      fireEvent.keyDown(box, { key: 'Enter' });
      await screen.findByRole('button', { name: 'Post it' });
    };
  },
};

describe.each([['the feedback box', sheet], ['a post Ask draws', ask]])('%s', (_name, box) => {
  it('sends nothing on the first press or the next once a renewal was refused, and asks the reader to sign in', async () => {
    signIn();
    const draw = box.open();
    expect(await signedIn()).toBe(true);
    // An hour later, signed out on another device.
    vi.setSystemTime(new Date(OPENED.getTime() + 61 * 60_000));
    await draw();
    await waitFor(() => expect(renewals.length).toBeGreaterThan(0));
    press(box.post);
    await sentNothing();
    // The library has deleted it by now, and says nothing is wrong.
    const later = await createSupabaseBrowserClient()!.auth.getSession();
    expect([later.data.session, later.error]).toEqual([null, null]);
    press('Try again');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Posting' })).toBeNull());
    expect(posts).toEqual([]);
  });

  it('sends nothing when the server had already cleared the sign-in before the post was drawn', async () => {
    signIn();
    const draw = box.open();
    expect(await signedIn()).toBe(true);
    clearSignIn();
    await draw();
    press(box.post);
    await sentNothing();
    expect(renewals).toEqual([]);
  });
});

describe('signing out here, on purpose', () => {
  it.each([
    ['the account menu', () => <AccountMenu />, () => fireEvent.click(screen.getByLabelText('Account menu'))],
    ['the Account page', () => <AccountHub />, () => {}],
  ])('from %s makes the reader a guest, who can post', async (_where, page, open) => {
    signIn();
    render(page());
    const draw = sheet.open();
    expect(await signedIn()).toBe(true);
    open();
    fireEvent.click(await screen.findByText('Sign out'));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/welcome'));
    expect(await signedIn()).toBe(false);
    // The welcome page opens, as the press asked. Until then the old screen posts nothing.
    pathname = '/welcome';
    render(<PageOwnerGuard />);
    await draw();
    press(sheet.post);
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(screen.queryByText('Lyra could not find your sign-in.')).toBeNull();
  });
});
