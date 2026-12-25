// @vitest-environment jsdom
/**
 * A public post from the feedback box never carries a link, an email address, a money amount or a ticker the
 * reader holds or watches. They are taken out before the post is shown, each marked, and what is shown is sent.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackWidget } from '@/components/FeedbackWidget';
import { forgetDraft } from '@/lib/feedback/draft';
import { forgetAccount } from '@/lib/feedback/own';
import { MARK } from '@/lib/feedback/personal';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import { saveLocalWatchlist } from '@/lib/local-watchlist';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

let session: object | null;
let whoAsked: number;
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { getSession: async () => { whoAsked += 1; return { data: { session } }; } } }),
}));

const issue = { number: 12, url: 'https://github.com/owner/repo/issues/12', at: '2026-12-21T04:00:00Z' };
let channel: object;
let account: () => Promise<Response>;
let reply: object;
const posts: Array<Record<string, unknown>> = [];
const asked: string[] = [];

beforeEach(() => {
  session = null;
  whoAsked = 0;
  forgetAccount();
  channel = { ok: true, publicRepo: 'owner/repo', privateContact: false };
  account = async () => Response.json({ ok: true, own: [] });
  reply = { ok: true, filed: true, issue, keep: null };
  window.localStorage.clear();
  forgetDraft();
  posts.length = 0;
  asked.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return Response.json(reply);
    }
    asked.push(url);
    return url === '/api/feedback/own' ? account() : Response.json(channel);
  }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const card = () => screen.getByRole('group', { name: 'What goes on GitHub' });
const type = (words: string) => fireEvent.change(document.querySelector('textarea') as HTMLTextAreaElement, { target: { value: words } });
async function write(words: string) {
  const page = render(<FeedbackWidget open onClose={() => {}} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Bug' }));
  type(words);
  await screen.findByRole('button', { name: 'Post it on GitHub' });
  return page;
}
const { link: L, email: E, amount: A, ticker: T } = MARK;

describe('a public post from the feedback box', () => {
  it("shows the post with a link, an address, an amount and the reader's ticker taken out and marked, says so, and posts those words", async () => {
    saveLocalHoldings([{ symbol: 'CBA.AX', quantity: 10, averageBuyPrice: 100 }]);
    saveLocalWatchlist([{ symbol: 'TSLA' }]);
    await write('CBA is wrong at $27.50. TSLA too, see https://example.com/x or write to me@example.com');
    const shown = `${T} is wrong at ${A}`;
    const rest = `${T} too, see ${L} or write to ${E}`;
    await waitFor(() => expect(card().textContent).toContain(`Bug: ${shown}${rest}`));
    for (const gone of ['CBA', 'TSLA', '27.50', 'example.com']) expect(card().textContent).not.toContain(gone);
    expect(screen.getByText('Lyra took out 1 link, 1 email address, 1 amount and 2 tickers you hold or watch.')).toBeTruthy();
    expect(screen.getByText('The post shows where each one was.')).toBeTruthy();
    // Nothing has gone anywhere yet, and the reader can still leave.
    expect(posts).toEqual([]);

    press('Post it on GitHub');
    await screen.findByText('#12');
    expect(posts).toEqual([{ type: 'bug', message: `${shown}. ${rest}`, email: '', agreedPublic: true }]);
    // The posted card says its kind on one line and the post's own words on the next.
    expect(screen.getByText('Bug')).toBeTruthy();
    expect(screen.getByText(shown)).toBeTruthy();
  });

  it("takes out a ticker that is on a signed-in reader's account", async () => {
    session = { user: { id: 'u1' } };
    account = async () => Response.json({ ok: true, own: ['NVDA'] });
    await write('The NVDA page is blank');
    await waitFor(() => expect(card().textContent).toContain(`Bug: The ${T} page is blank`));
    expect(screen.getByText('Lyra took out 1 ticker you hold or watch.')).toBeTruthy();
    press('Post it on GitHub');
    await screen.findByText('#12');
    expect(posts).toEqual([{ type: 'bug', message: `The ${T} page is blank`, email: '', agreedPublic: true }]);
  });

  it('leaves a ticker that is not theirs, and says nothing when nothing was taken out', async () => {
    saveLocalWatchlist([{ symbol: 'TSLA' }]);
    await write('The NVDA page is blank at 8am');
    await waitFor(() => expect(asked).toContain('/api/feedback'));
    expect(card().textContent).toContain('Bug: The NVDA page is blank at 8am');
    expect(screen.queryByText(/Lyra took out/)).toBeNull();
    expect(screen.queryByText(/could not check/)).toBeNull();
    press('Post it on GitHub');
    await screen.findByText('#12');
    expect(posts).toEqual([{ type: 'bug', message: 'The NVDA page is blank at 8am', email: '', agreedPublic: true }]);
  });

  it("says it could not check when the account's lists could not be read, and still takes out what has a shape", async () => {
    session = { user: { id: 'u1' } };
    account = async () => Response.json({ ok: false }, { status: 500 });
    await write('NVDA shows $120');
    expect(await screen.findByText('Lyra could not check for tickers you hold or watch.')).toBeTruthy();
    expect(screen.getByText('Lyra will check again before it posts.')).toBeTruthy();
    expect(card().textContent).toContain(`Bug: NVDA shows ${A}`);
    expect(screen.getByText('Lyra took out 1 amount.')).toBeTruthy();
    press('Post it on GitHub');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Posting' })).toBeNull());
    expect(posts).toEqual([]);
    expect(screen.getByText('Nothing was posted.')).toBeTruthy();
    expect(card().textContent).toContain(`Bug: NVDA shows ${A}`);
  });

  it.each([
    ['fails', (_limit: AbortController, answer: (r: Response) => void) => answer(Response.json({ ok: false }, { status: 500 }))],
    ['runs past its limit', (limit: AbortController) => limit.abort(new DOMException('too slow', 'TimeoutError'))],
  ])('sends nothing when the read of their tickers %s after the button is pressed, says so, and checks again on the next press', async (_what, end) => {
    session = { user: { id: 'u1' } };
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    let answer: (r: Response) => void = () => {};
    account = () => new Promise((resolve, reject) => {
      answer = resolve;
      limit.signal.addEventListener('abort', () => reject(limit.signal.reason));
    });
    await write('NVDA is blank');
    await waitFor(() => expect(asked).toContain('/api/feedback/own'));
    expect(timeout).toHaveBeenCalledWith(5_000);
    press('Post it on GitHub');
    end(limit, answer);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Posting' })).toBeNull());
    expect(posts).toEqual([]);
    expect(screen.getAllByText('Lyra could not check for tickers you hold or watch.')).toHaveLength(1);
    expect(screen.getByText('Nothing was posted.')).toBeTruthy();
    expect(card().textContent).toContain('Bug: NVDA is blank');

    account = async () => Response.json({ ok: true, own: ['NVDA'] });
    press('Try again');
    await screen.findByRole('button', { name: 'Post it on GitHub' });
    expect(card().textContent).toContain(`Bug: ${T} is blank`);
    expect(screen.queryByText(/could not check|Nothing was posted/)).toBeNull();
    expect(posts).toEqual([]);
    press('Post it on GitHub');
    await screen.findByText('#12');
    expect(posts).toEqual([{ type: 'bug', message: `${T} is blank`, email: '', agreedPublic: true }]);
  });

  it('shows the post again and sends nothing when their tickers arrive after the button is pressed and change it', async () => {
    session = { user: { id: 'u1' } };
    let land: (answer: Response) => void = () => {};
    account = () => new Promise((resolve) => { land = resolve; });
    await write('NVDA is blank');
    await waitFor(() => expect(asked).toContain('/api/feedback/own'));
    expect(card().textContent).toContain('Bug: NVDA is blank');
    press('Post it on GitHub');
    land(Response.json({ ok: true, own: ['NVDA'] }));
    await waitFor(() => expect(card().textContent).toContain(`Bug: ${T} is blank`));
    await screen.findByRole('button', { name: 'Post it on GitHub' });
    expect(posts).toEqual([]);

    press('Post it on GitHub');
    await screen.findByText('#12');
    expect(posts).toEqual([{ type: 'bug', message: `${T} is blank`, email: '', agreedPublic: true }]);
  });

  it('sends nothing when the sign-in is gone before the sheet opens, says to sign in, and checks once they have', async () => {
    session = { user: { id: 'u1' } };
    const page = render(<FeedbackWidget open={false} onClose={() => {}} />);
    await waitFor(() => expect(whoAsked).toBeGreaterThan(0));
    session = null;
    page.rerender(<FeedbackWidget open onClose={() => {}} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Bug' }));
    type('NVDA is blank');
    expect(await screen.findByText('Sign in again before you post.')).toBeTruthy();
    press('Post it on GitHub');
    expect(await screen.findByText('Lyra could not find your sign-in.')).toBeTruthy();
    expect(screen.getByText('Nothing was posted.')).toBeTruthy();
    expect(card().textContent).toContain('Bug: NVDA is blank');
    expect(posts).toEqual([]);

    // Signed in again, in another tab.
    session = { user: { id: 'u1' } };
    account = async () => Response.json({ ok: true, own: ['NVDA'] });
    press('Try again');
    await screen.findByRole('button', { name: 'Post it on GitHub' });
    expect(card().textContent).toContain(`Bug: ${T} is blank`);
    expect(posts).toEqual([]);
  });

  it('posts from the first press when the tickers that arrive change nothing', async () => {
    session = { user: { id: 'u1' } };
    let land: (answer: Response) => void = () => {};
    account = () => new Promise((resolve) => { land = resolve; });
    await write('NVDA is blank');
    await waitFor(() => expect(asked).toContain('/api/feedback/own'));
    press('Post it on GitHub');
    expect(posts).toEqual([]);
    land(Response.json({ ok: true, own: ['TSLA'] }));
    await screen.findByText('#12');
    expect(posts).toEqual([{ type: 'bug', message: 'NVDA is blank', email: '', agreedPublic: true }]);
  });

  it('will not post words that pass the limit once they are marked, and says why', async () => {
    await write('a@b.co '.repeat(400));
    expect(await screen.findByText('Shorten it to post it: with the marks it is past 4,000 characters.')).toBeTruthy();
    press('Post it on GitHub');
    await waitFor(() => expect(asked).toContain('/api/feedback'));
    expect(posts).toEqual([]);
    type('a@b.co is my address');
    await waitFor(() => expect(screen.queryByText(/Shorten it to post it/)).toBeNull());
    press('Post it on GitHub');
    await screen.findByText('#12');
    expect(posts).toEqual([{ type: 'bug', message: `${E} is my address`, email: '', agreedPublic: true }]);
  });
});

describe('a private send, where issues are switched off', () => {
  it('goes as typed, asks for no list of tickers and marks nothing', async () => {
    channel = { ok: true, publicRepo: null, privateContact: true };
    reply = { ok: true, filed: true, url: null, issue: null };
    session = { user: { id: 'u1' } };
    saveLocalWatchlist([{ symbol: 'TSLA' }]);
    const typed = 'TSLA shows $120, see https://example.com or write to me@example.com';
    render(<FeedbackWidget open onClose={() => {}} />);
    type(typed);
    await waitFor(() => expect(asked).toContain('/api/feedback'));
    press('Send feedback');
    await waitFor(() => expect(screen.getByText('Thanks - we got it.')).toBeTruthy());
    expect(posts).toEqual([{ type: 'idea', message: typed, email: '' }]);
    expect(asked).not.toContain('/api/feedback/own');
    expect(document.body.textContent).not.toContain('removed]');
  });
});
