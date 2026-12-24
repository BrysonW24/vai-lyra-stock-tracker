// @vitest-environment jsdom
/** Which tickers the feedback box counts as the reader's own: the account's, and this device's. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import { saveLocalWatchlist } from '@/lib/local-watchlist';

let configured: boolean;
let session: object | null;
let signInError: object | null;
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session }, error: signInError }) } }),
}));

import { readOwn } from '@/lib/feedback/own';

const asked: string[] = [];
let answer: () => Promise<Response>;

beforeEach(() => {
  configured = true;
  session = { user: { id: 'u1' } };
  signInError = null;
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

  it('ignore anything in the answer that is not a ticker', async () => {
    answer = async () => Response.json({ ok: true, own: ['NVDA', 7, null, { symbol: 'X' }] });
    expect(await readOwn()).toEqual({ tickers: ['NVDA'], read: true });
  });
});
