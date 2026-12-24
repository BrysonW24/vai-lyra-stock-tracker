// @vitest-environment jsdom
/**
 * Creating an account after Look around: what the visitor kept on this device comes along, whatever order they did
 * things in. Setup's snapshot is from the moment it ended, so a broker file loaded after it was left behind.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveDemoCarryover } from '@/lib/demo-carryover';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import { saveLocalWatchlist } from '@/lib/local-watchlist';
import { createInitialOnboardingState, type OnboardingState } from '@/lib/onboarding';
import { saveOnboardingProgress } from '@/lib/onboarding-progress';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const updateUser = vi.fn(async () => ({ error: null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({
    auth: { updateUser, getSession: async () => ({ data: { session: { user: { user_metadata: {} } } } }) },
  }),
}));

import OnboardingPage from '@/app/onboarding/page';

type Sent = Record<string, unknown> & { symbol: string };
let holdings: Sent[] | null;
let names: Sent[];

beforeEach(() => {
  installMemoryStorage();
  holdings = null;
  names = [];
  updateUser.mockClear();
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url === '/api/portfolio' && init?.method === 'PUT') holdings = body.holdings;
    if (url === '/api/watchlist' && init?.method === 'POST') names.push(body);
    if (url === '/api/portfolio' && !init?.method) return { ok: true, status: 200, json: async () => ({ ok: true, held: [] }) };
    return { ok: true, status: 200, json: async () => ({ ok: true, profile: null, baseCurrency: null, skipped: [], added: [], alreadyHeld: [] }) };
  });
  window.history.replaceState(null, '', '/onboarding');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = 'lyra_onboarded=; path=/; max-age=0';
});

const CBA = { symbol: 'CBA.AX', quantity: 5, averageBuyPrice: 100, purchaseDate: '2025-02-03' };
const BHP = { symbol: 'BHP.AX', quantity: 400, averageBuyPrice: 40, brokerageFee: 19.95, purchaseDate: '2025-06-30' };
const setup = (more: Partial<OnboardingState>): OnboardingState => ({ ...createInitialOnboardingState('full_setup'), ...more });

/** The first screen after sign-up, for a visitor who finished setup on Look around. By its words: jsdom cannot compute its padding. */
async function keepIt() {
  render(<OnboardingPage />);
  fireEvent.click(await screen.findByText('Save to my account'));
  await waitFor(() => expect(updateUser).toHaveBeenCalled());
}

describe('setup finished on Look around, then an account', () => {
  it('a broker file loaded after setup comes along, with its fees and days, and the screen counts it', async () => {
    saveDemoCarryover(setup({ portfolio: [{ ...CBA }] }), '2026-12-24T00:00:00Z');
    saveLocalHoldings([CBA, BHP]);
    render(<OnboardingPage />);
    expect(await screen.findByText('2 holdings')).toBeTruthy();
    cleanup();
    await keepIt();
    expect(holdings).toEqual([
      { symbol: 'CBA.AX', quantity: 5, averageBuyPrice: 100, purchaseDate: '2025-02-03' },
      { symbol: 'BHP.AX', quantity: 400, averageBuyPrice: 40, brokerageFee: 19.95, purchaseDate: '2025-06-30' },
    ]);
  });

  it('a holding changed or removed after setup goes as it is now', async () => {
    saveDemoCarryover(setup({ portfolio: [{ ...CBA }, { ...BHP }] }), '2026-12-24T00:00:00Z');
    saveLocalHoldings([{ ...CBA, quantity: 9 }]);
    await keepIt();
    expect(holdings?.map((sent) => [sent.symbol, sent.quantity])).toEqual([['CBA.AX', 9]]);
  });

  it('every holding removed since: none is brought back', async () => {
    saveDemoCarryover(setup({ portfolio: [{ ...CBA }] }), '2026-12-24T00:00:00Z');
    saveLocalHoldings([]);
    await keepIt();
    expect(holdings).toBeNull();
  });

  it('a list this device never kept is taken from the setup, so nothing typed is lost', async () => {
    saveDemoCarryover(setup({ portfolio: [{ ...CBA }], watchlist: [{ symbol: 'NVDA' }] }), '2026-12-24T00:00:00Z');
    await keepIt();
    expect(holdings?.map((sent) => sent.symbol)).toEqual(['CBA.AX']);
    expect(names.map((sent) => sent.symbol)).toEqual(['NVDA']);
  });

  it('a name watched after setup comes along; one removed stays off, a name typed under Markets too', async () => {
    saveDemoCarryover(
      setup({ watchlist: [{ symbol: 'NVDA', alertPcts: [5, 10] }, { symbol: 'AMD' }], marketUniverse: { selectedCategories: [], customTickers: ['WES.AX', 'TLS.AX'] } }),
      '2026-12-24T00:00:00Z',
    );
    saveLocalWatchlist([{ symbol: 'NVDA', targetBuyPrice: 90, targetSignalScore: 70 }, { symbol: 'WES.AX' }, { symbol: 'WDS.AX' }]);
    await keepIt();
    expect(names.map((sent) => sent.symbol)).toEqual(['NVDA', 'WES.AX', 'WDS.AX']);
    // The level set since, beside the price-move alerts only setup knows.
    expect(names[0]).toMatchObject({ targetPrice: 90, targetSignalScore: 70, movementAlertPcts: [5, 10] });
  });
});

describe('setup left half way on Look around, then an account', () => {
  const half = (more: Partial<OnboardingState>) =>
    saveOnboardingProgress({ state: setup({ completedSteps: [1, 2, 3, 4, 5, 6, 7, 8], ...more }), currentStep: 9, phase: 'questionnaire', savedAt: '2026-12-24T00:00:00Z' });
  async function finish() {
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByText('Open command centre'));
    await waitFor(() => expect(updateUser).toHaveBeenCalled());
  }

  it('what this device keeps is added to what was typed, and the device has the last word on a name in both', async () => {
    half({ portfolio: [{ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 }, { ...CBA, quantity: 1 }] });
    saveLocalHoldings([CBA, BHP]);
    await finish();
    expect(holdings?.map((sent) => [sent.symbol, sent.quantity])).toEqual([['CBA.AX', 5], ['BHP.AX', 400], ['NVDA', 2]]);
  });

  it('a holding taken off the list in this run is not put back when the page is opened again', async () => {
    half({ broughtFromDevice: true, portfolio: [{ ...CBA }] });
    saveLocalHoldings([CBA, BHP]);
    await finish();
    expect(holdings?.map((sent) => sent.symbol)).toEqual(['CBA.AX']);
  });
});
