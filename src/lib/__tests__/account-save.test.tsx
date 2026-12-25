// @vitest-environment jsdom
/** A save meant for the account: Solo makes no request and keeps its own copy; an account is still sent it. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({ account: false }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => hoisted.account,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/preferences/check-in', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/preferences/check-in')>()),
  checkInDue: () => true,
}));
vi.mock('@/lib/next-best-actions', () => ({
  computeNextBestActions: () => [{ id: 'a1', priority: 1, kind: 'watch', tone: 'info', title: 'Watch NVDA', detail: '', symbol: 'NVDA', cta: { label: 'Add NVDA', addWatchlist: true } }],
}));
// Adding to a holding reads the share's splits first. None here.
vi.mock('@/lib/request-holding-actions', () => ({ requestHoldingActions: async (symbol: string) => ({ [symbol]: { splits: [], closes: {} } }) }));

import { NextBestActions } from '@/components/NextBestActions';
import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { CheckInCard } from '@/components/preferences/CheckInCard';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { accountSave } from '@/lib/account-save';
import { saveAlertPrefs } from '@/lib/alert-prefs';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import type { OnboardingState } from '@/lib/onboarding';
import { saveOnboardingBeat } from '@/lib/onboarding-beat';
import { syncOperatorProfile } from '@/lib/sync-onboarding';

let writes: string[] = [];

beforeEach(() => {
  writes = [];
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
    },
  });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') writes.push(url);
    return new Response(JSON.stringify({ ok: true, valid: true }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const state = {
  watchlist: [{ symbol: 'NVDA' }],
  portfolio: [{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }],
  capital: {},
} as unknown as OnboardingState;
const beat = (name: 'watchlist' | 'holdings' | 'capital') => () => saveOnboardingBeat(name, state, { localMode: !hoisted.account, demoTour: false, added: new Set() });
const submit = (field: HTMLElement) => fireEvent.submit(field.closest('form')!);

const saves: Array<[string, string, () => unknown]> = [
  [
    'the add-holding form',
    '/api/portfolio',
    () => {
      render(<AddHoldingForm />);
      // The form checks its boxes first, so a save needs the three it requires.
      fireEvent.change(screen.getByPlaceholderText('Ticker'), { target: { value: 'NVDA' } });
      fireEvent.change(screen.getByPlaceholderText('Quantity'), { target: { value: '2' } });
      fireEvent.change(screen.getByPlaceholderText('Average buy price'), { target: { value: '100' } });
      submit(screen.getByPlaceholderText('Quantity'));
    },
  ],
  [
    'the watch rule form',
    '/api/watchlist',
    () => {
      render(<AddWatchRuleForm />);
      // The form refuses a blank or non-ticker name before it saves, so the test names one.
      fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'NVDA' } });
      submit(screen.getByLabelText(/^Price level/));
    },
  ],
  [
    'a suggested name',
    '/api/watchlist',
    () => {
      render(<NextBestActions signals={[]} portfolio={[]} watchlist={[]} />);
      fireEvent.click(screen.getByText('Add NVDA'));
    },
  ],
  [
    'the check-in',
    '/api/preferences',
    () => {
      render(<CheckInCard />);
      fireEvent.click(screen.getByText('Not now'));
    },
  ],
  ['a setup watchlist answer', '/api/watchlist', beat('watchlist')],
  ['a setup holdings answer', '/api/portfolio', beat('holdings')],
  ['a setup capital answer', '/api/onboarding', beat('capital')],
  ['the setup profile', '/api/onboarding', () => syncOperatorProfile(undefined)],
  ['an alert mode', '/api/notifications', () => saveAlertPrefs({ mode: 'quiet' })],
];

describe.each(saves)('%s', (_name, route, save) => {
  it(`makes no request to ${route} in Solo`, async () => {
    hoisted.account = false;
    await save();
    await new Promise((done) => setTimeout(done, 20));
    expect(writes).not.toContain(route);
  });

  it(`is still sent to ${route} with an account`, async () => {
    hoisted.account = true;
    await save();
    await waitFor(() => expect(writes).toContain(route));
  });
});

/**
 * Look around has no session, so the account could only answer "Sign in to save your portfolio" once a
 * holding was typed. It is kept on this device instead, where setup keeps a tour's answers.
 */
describe('a holding added on a tour', () => {
  const addHolding = saves[0][2];
  beforeEach(() => {
    hoisted.account = true;
    document.cookie = 'lyra_demo=1';
  });
  afterEach(() => {
    document.cookie = 'lyra_demo=; max-age=0';
  });

  it('is kept on this device, and the account is asked nothing', async () => {
    await addHolding();
    await waitFor(() => expect(loadLocalHoldings()).toEqual([expect.objectContaining({ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 })]));
    expect(writes).not.toContain('/api/portfolio');
  });

  it('asks before a second buy takes the place of the first', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 3, averageBuyPrice: 90 }]);
    await addHolding();
    fireEvent.click(await screen.findByRole('button', { name: 'Add 2 more' }));
    await waitFor(() => expect(loadLocalHoldings()).toEqual([expect.objectContaining({ symbol: 'NVDA', quantity: 5, averageBuyPrice: 94 })]));
    expect(writes).not.toContain('/api/portfolio');
  });

  it('still sends the account a save that this device cannot keep', async () => {
    await accountSave('/api/watchlist', { method: 'POST', body: '{}' });
    expect(writes).toContain('/api/watchlist');
  });
});
