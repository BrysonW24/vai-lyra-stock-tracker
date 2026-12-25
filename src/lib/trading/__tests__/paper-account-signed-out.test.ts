/**
 * The fact the Practice account's "You are not signed in." words rest on. On a site with accounts, a
 * paper fill made by nobody is saved to no account, and the account read back for nobody is empty
 * whatever was filled. If either half changes, the words on the page change with it
 * (src/components/paper-bot/__tests__/paper-fill-signed-out.test.tsx).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const site = vi.hoisted(() => ({ accounts: true }));
vi.mock('@/lib/supabase/server', () => ({
  // A site with accounts and nobody signed in. A site with no accounts has no client at all.
  createSupabaseServerClient: async () => (site.accounts ? { auth: { getUser: async () => ({ data: { user: null } }) } } : null),
}));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals: [] }) }));

import { buildPaperOrderIntent } from '../order-intent-builder';
import { getPaperAccountSummaryAuthAware, persistFillIfAuthed } from '../paper-account-repo';
import { recordPaperFill } from '../paper-account-store';
import type { PaperFill } from '../paper-bot';

const intent = buildPaperOrderIntent({ userId: 'local', symbol: 'NVDA', side: 'buy', quantity: 10, referencePrice: 100, signalSnapshot: {}, evidenceRefs: [] });
const fill: PaperFill = {
  symbol: 'NVDA', side: 'buy', quantity: 10, fillPrice: 100, notional: 1000, simulatedFee: 1, currencyCost: null, simulatedSlippage: 0,
  fillTimestamp: '2026-12-21T04:00:00Z', sourceOrderIntentId: intent.id,
};

afterEach(() => {
  site.accounts = true;
  vi.unstubAllEnvs();
});

describe('a paper fill made by nobody, on a site with accounts', () => {
  it('is saved to no account, and the account read back is empty and says nobody is signed in', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://accounts.example');
    // What an approved fill does: it goes into the server's memory, then to the account if there is one.
    recordPaperFill(fill);
    expect(await persistFillIfAuthed(fill, intent)).toBe(false);

    const account = (await getPaperAccountSummaryAuthAware())!;
    expect(account.signedOut).toBe(true);
    expect(account).toMatchObject({ fillCount: 0, openPositions: 0, positions: [], dataSource: 'demo', currency: 'USD' });
    expect(account.equity).toBe(account.startingEquity);
  });

  it('is kept for the session on a site with no accounts, which never says to sign in', async () => {
    site.accounts = false;
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('SUPABASE_URL', '');
    recordPaperFill(fill);

    const account = (await getPaperAccountSummaryAuthAware())!;
    expect(account.signedOut).toBeUndefined();
    expect(account.fillCount).toBeGreaterThan(0);
    expect(account.positions.map((position) => position.symbol)).toEqual(['NVDA']);
  });
});
