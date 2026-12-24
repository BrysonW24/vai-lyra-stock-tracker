// @vitest-environment jsdom
/** Which tickers the feedback box counts as the reader's own: the account's, and this device's. */
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import { saveLocalWatchlist } from '@/lib/local-watchlist';

let configured: boolean;
let session: object | null;
let signInError: object | null;
let whoAsked: number;
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({ auth: { getSession: async () => { whoAsked += 1; return { data: { session }, error: signInError }; } } }),
}));

import { forgetAccount, readOwn, useOwn } from '@/lib/feedback/own';

const asked: string[] = [];
let answer: () => Promise<Response>;

beforeEach(() => {
  configured = true;
  forgetAccount();
  session = { user: { id: 'u1' } };
  signInError = null;
  whoAsked = 0;
  asked.length = 0;
  answer = async () => Response.json({ ok: true, own: ['NVDA', 'TSLA'] });
  window.localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    asked.push(url);
    return answer();
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the reader's own tickers", () => {
  it("are the account's and this device's together", async () => {
    saveLocalHoldings([{ symbol: 'CBA.AX', quantity: 10, averageBuyPrice: 100 }]);
    saveLocalWatchlist([{ symbol: 'BHP.AX' }]);
    const own = await readOwn();
    expect(own.read).toBe(true);
    expect([...own.tickers].sort()).toEqual(['BHP.AX', 'CBA.AX', 'NVDA', 'TSLA']);
    expect(asked).toEqual(['/api/feedback/own']);
  });

  it.each([
    ['on Solo, where there is no account', false, null],
    ['for a guest', true, null],
  ])("are this device's alone %s, and nothing is asked", async (_what, isConfigured, theSession) => {
    configured = isConfigured;
    session = theSession;
    saveLocalHoldings([{ symbol: 'CBA.AX', quantity: 10, averageBuyPrice: 100 }]);
    expect(await readOwn()).toEqual({ tickers: ['CBA.AX'], read: true });
    expect(asked).toEqual([]);
  });

  it.each([
    ['says it could not', async () => Response.json({ ok: false }, { status: 500 })],
    ['asks the reader to wait', async () => Response.json({ ok: false }, { status: 429 })],
    ['does not answer', async () => { throw new Error('offline'); }],
    ['answers with something else', async () => new Response('<html>', { status: 502 })],
  ])("are not known when the account %s: the device's are still used", async (_what, reply) => {
    answer = reply as () => Promise<Response>;
    saveLocalWatchlist([{ symbol: 'BHP.AX' }]);
    expect(await readOwn()).toEqual({ tickers: ['BHP.AX'], read: false });
  });

  it('are not known when the sign-in could not be renewed: that is not a guest', async () => {
    session = null;
    signInError = { message: 'Failed to fetch' };
    saveLocalWatchlist([{ symbol: 'BHP.AX' }]);
    expect(await readOwn()).toEqual({ tickers: ['BHP.AX'], read: false });
  });

  it('are still not known on the next read, when the sign-in that could not be renewed is gone and there is no error', async () => {
    session = null;
    signInError = { message: 'Invalid Refresh Token' };
    expect(await readOwn()).toEqual({ tickers: [], read: false });
    signInError = null;
    expect(await readOwn()).toEqual({ tickers: [], read: false, signedOut: true });
    expect(await readOwn()).toEqual({ tickers: [], read: false, signedOut: true });
    expect(asked).toEqual([]);
  });

  it('are not known when the sign-in went before the first read, on a page opened with one', async () => {
    const { result } = renderHook(() => useOwn(false));
    // Opening the page asks who is signed in, and nothing else.
    await waitFor(() => expect(whoAsked).toBeGreaterThan(0));
    session = null;
    expect(await result.current.read()).toEqual({ tickers: [], read: false, signedOut: true });
    expect(asked).toEqual([]);
  });

  it('are not known when the server finds no sign-in, as after signing out on another device', async () => {
    answer = async () => Response.json({ ok: false }, { status: 401 });
    expect(await readOwn()).toEqual({ tickers: [], read: false, signedOut: true });
  });

  it("are this device's alone again once the reader signs out here", async () => {
    await readOwn();
    session = null;
    forgetAccount();
    saveLocalWatchlist([{ symbol: 'BHP.AX' }]);
    expect(await readOwn()).toEqual({ tickers: ['BHP.AX'], read: true });
  });

  it('ignore anything in the answer that is not a ticker', async () => {
    answer = async () => Response.json({ ok: true, own: ['NVDA', 7, null, { symbol: 'X' }] });
    expect(await readOwn()).toEqual({ tickers: ['NVDA'], read: true });
  });
});
