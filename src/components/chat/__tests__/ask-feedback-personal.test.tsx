// @vitest-environment jsdom
/** A post Ask draws for the reader has what is personal taken out and marked before they are asked to post it. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { forgetAccount } from '@/lib/feedback/own';
import { MARK } from '@/lib/feedback/personal';
import { saveLocalHoldings } from '@/lib/local-portfolio';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }) }));

let session: object | null;
let whoAsked: number;
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { getSession: async () => { whoAsked += 1; return { data: { session } }; } } }),
}));

const ISSUE = { number: 12, url: 'https://github.com/owner/repo/issues/12', at: '2026-12-21T04:00:00Z' };
let account: () => Promise<Response>;
const posts: unknown[] = [];
const models: string[] = [];

beforeEach(() => {
  session = null;
  whoAsked = 0;
  forgetAccount();
  account = async () => Response.json({ ok: true, own: [] });
  posts.length = 0;
  models.length = 0;
  window.localStorage.clear();
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: false });
    if (url === '/api/feedback/own') return account();
    if (url === '/api/feedback' && init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)));
      return Response.json({ ok: true, filed: true, issue: ISSUE, keep: null });
    }
    if (url === '/api/feedback') return Response.json({ ok: true, publicRepo: 'owner/repo', privateContact: false });
    models.push(String(init?.body));
    return Response.json({ ok: true, text: 'An answer.' });
  }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const box = () => screen.findByLabelText<HTMLTextAreaElement>('Message to Lyra');
async function say(words: string) {
  fireEvent.change(await box(), { target: { value: words } });
  fireEvent.keyDown(await box(), { key: 'Enter' });
}
const card = () => screen.findByRole('group', { name: 'What goes on GitHub' });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const { link: L, amount: A, ticker: T } = MARK;

describe('a post Ask draws', () => {
  it("has a link, an amount and the reader's ticker taken out and marked, says so, and posts those words", async () => {
    saveLocalHoldings([{ symbol: 'CBA.AX', quantity: 10, averageBuyPrice: 100 }]);
    render(<ChatWidget open onClose={() => {}} />);
    await say('Report a bug: CBA shows $27.50, see https://example.com/x');
    await waitFor(async () => expect((await card()).textContent).toContain(`${T} shows ${A}, see ${L}`));
    for (const gone of ['CBA', '27.50', 'example.com']) expect((await card()).textContent).not.toContain(gone);
    expect(screen.getByText('Lyra took out 1 link, 1 amount and 1 ticker you hold or watch.')).toBeTruthy();
    expect([posts, models]).toEqual([[], []]);

    press('Post it');
    await screen.findByText('It is issue #12.');
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ type: 'bug', email: '', agreedPublic: true, from: 'ask' });
    const sent = (posts[0] as { message: string }).message;
    expect(sent).toContain(`${T} shows ${A}, see ${L}`);
    for (const gone of ['CBA', '27.50', 'example.com']) expect(sent).not.toContain(gone);
  });

  it("takes out a ticker on a signed-in reader's account, and says when it could not check", async () => {
    session = { user: { id: 'u1' } };
    account = async () => Response.json({ ok: true, own: ['NVDA'] });
    const page = render(<ChatWidget open onClose={() => {}} />);
    await say('Report a bug: the NVDA page is blank');
    await waitFor(async () => expect((await card()).textContent).toContain(`${T} page is blank`));
    expect(screen.getByText('Lyra took out 1 ticker you hold or watch.')).toBeTruthy();
    page.unmount();

    account = async () => Response.json({ ok: false }, { status: 500 });
    window.localStorage.clear();
    render(<ChatWidget open onClose={() => {}} />);
    await say('Report a bug: the NVDA page is blank');
    expect(await screen.findByText('Lyra could not check for tickers you hold or watch.')).toBeTruthy();
    expect((await card()).textContent).toContain('NVDA page is blank');
  });

  it('sends nothing and shows the post again when their tickers arrive after Post it is pressed and change it', async () => {
    session = { user: { id: 'u1' } };
    let land: (answer: Response) => void = () => {};
    account = () => new Promise((resolve) => { land = resolve; });
    render(<ChatWidget open onClose={() => {}} />);
    await say('Report a bug: the NVDA page is blank');
    expect((await card()).textContent).toContain('NVDA page is blank');
    press('Post it');
    // The press is answered at once, and nothing leaves while the list is still on its way.
    expect(screen.getByRole('button', { name: 'Posting' })).toBeTruthy();
    expect(posts).toEqual([]);
    // land() hands the list over, so it does nothing until the app has asked for it.
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/feedback/own', expect.anything()));
    land(Response.json({ ok: true, own: ['NVDA'] }));
    await waitFor(async () => expect((await card()).textContent).toContain(`${T} page is blank`));
    await screen.findByRole('button', { name: 'Post it' });
    expect(screen.getByText('Lyra took out 1 ticker you hold or watch.')).toBeTruthy();
    expect(posts).toEqual([]);

    press('Post it');
    await screen.findByText('It is issue #12.');
    expect(posts).toHaveLength(1);
    expect((posts[0] as { message: string }).message).toContain(`${T} page is blank`);
    expect((posts[0] as { message: string }).message).not.toContain('NVDA');
  });

  it('posts from the first press when the tickers that arrive change nothing, and the button says Posting meanwhile', async () => {
    session = { user: { id: 'u1' } };
    let land: (answer: Response) => void = () => {};
    account = () => new Promise((resolve) => { land = resolve; });
    render(<ChatWidget open onClose={() => {}} />);
    await say('Report a bug: the NVDA page is blank');
    await card();
    press('Post it');
    expect(screen.getByRole('button', { name: 'Posting' })).toBeTruthy();
    // land() hands the list over, so it does nothing until the app has asked for it.
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/feedback/own', expect.anything()));
    land(Response.json({ ok: true, own: ['TSLA'] }));
    await screen.findByText('It is issue #12.');
    expect(posts).toHaveLength(1);
    expect((posts[0] as { message: string }).message).toContain('NVDA page is blank');
  });

  it.each([
    ['fails', (_limit: AbortController, answer: (r: Response) => void) => answer(Response.json({ ok: false }, { status: 500 }))],
    ['runs past its limit', (limit: AbortController) => limit.abort(new DOMException('too slow', 'TimeoutError'))],
  ])('sends nothing when the read of their tickers %s after Post it is pressed, says so, and checks again on the next press', async (_what, end) => {
    session = { user: { id: 'u1' } };
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    let answer: (r: Response) => void = () => {};
    account = () => new Promise((resolve, reject) => {
      answer = resolve;
      limit.signal.addEventListener('abort', () => reject(limit.signal.reason));
    });
    render(<ChatWidget open onClose={() => {}} />);
    await say('Report a bug: the NVDA page is blank');
    await card();
    press('Post it');
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/feedback/own', expect.anything()));
    expect(timeout).toHaveBeenCalledWith(5_000);
    end(limit, answer);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Posting' })).toBeNull());
    expect(posts).toEqual([]);
    expect(screen.getAllByText('Lyra could not check for tickers you hold or watch.')).toHaveLength(1);
    expect(screen.getByText('Nothing was posted.')).toBeTruthy();
    expect((await card()).textContent).toContain('NVDA page is blank');

    account = async () => Response.json({ ok: true, own: ['NVDA'] });
    press('Try again');
    await screen.findByRole('button', { name: 'Post it' });
    expect((await card()).textContent).toContain(`${T} page is blank`);
    expect(screen.queryByText(/could not check|Nothing was posted/)).toBeNull();
    expect(posts).toEqual([]);
    press('Post it');
    await screen.findByText('It is issue #12.');
    expect((posts[0] as { message: string }).message).not.toContain('NVDA');
  });

  it('still sends nothing when Post it is pressed after it said it could not check', async () => {
    session = { user: { id: 'u1' } };
    account = async () => Response.json({ ok: false }, { status: 500 });
    render(<ChatWidget open onClose={() => {}} />);
    await say('Report a bug: the NVDA page is blank');
    expect(await screen.findByText('Lyra will check again before it posts.')).toBeTruthy();
    press('Post it');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Posting' })).toBeNull());
    expect(posts).toEqual([]);
    expect(screen.getByText('Nothing was posted.')).toBeTruthy();
  });

  it('sends nothing when the sign-in is gone before the post is drawn, says to sign in, and checks once they have', async () => {
    session = { user: { id: 'u1' } };
    render(<ChatWidget open onClose={() => {}} />);
    await waitFor(() => expect(whoAsked).toBeGreaterThan(0));
    session = null;
    await say('Report a bug: the NVDA page is blank');
    expect(await screen.findByText('Sign in again before you post.')).toBeTruthy();
    press('Post it');
    expect(await screen.findByText('Lyra could not find your sign-in.')).toBeTruthy();
    expect(screen.getByText('Nothing was posted.')).toBeTruthy();
    expect(posts).toEqual([]);
    press('Try again');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Posting' })).toBeNull());
    expect(posts).toEqual([]);

    // Signed in again, in another tab.
    session = { user: { id: 'u1' } };
    account = async () => Response.json({ ok: true, own: ['NVDA'] });
    press('Try again');
    await screen.findByRole('button', { name: 'Post it' });
    expect((await card()).textContent).toContain(`${T} page is blank`);
    expect(posts).toEqual([]);
  });

  it('says nothing when nothing was taken out, and Not now posts nothing', async () => {
    render(<ChatWidget open onClose={() => {}} />);
    await say('Report a bug: the chart is blank');
    await card();
    expect(screen.queryByText(/Lyra took out/)).toBeNull();
    expect(screen.queryByText(/could not check/)).toBeNull();
    press('Not now');
    expect(screen.getByText('Not posted.')).toBeTruthy();
    expect(posts).toEqual([]);
  });
});
