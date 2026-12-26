// @vitest-environment jsdom
/**
 * `/onboarding?beat=...` answers ONE question for someone who may already have a saved setup.
 * Finishing it must write that answer and nothing else - never the questionnaire's defaults.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalWatchlist, saveLocalWatchlist } from '@/lib/local-watchlist';
import { createInitialOnboardingState } from '@/lib/onboarding';
import { saveOnboardingProgress } from '@/lib/onboarding-progress';

let configured = true;
const replace = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({ auth: { updateUser: async () => ({ error: null }) } }),
}));

import OnboardingPage from '@/app/onboarding/page';

type Call = { url: string; method: string; body: Record<string, unknown> };
let calls: Call[];
let failing: string | null;

function memoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => void store.set(key, String(value)),
    removeItem: (key) => void store.delete(key),
    clear: () => store.clear(),
    key: (index) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };
}

beforeEach(() => {
  Object.defineProperty(window, 'localStorage', { value: memoryStorage(), configurable: true });
  configured = true;
  failing = null;
  calls = [];
  replace.mockClear();
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url !== '/api/activation' && init?.method) {
      calls.push({ url, method: init?.method ?? 'GET', body: JSON.parse(String(init?.body ?? '{}')) });
    }
    // Reading the saved answers: nothing saved yet, so each question here is a first answer.
    if (!init?.method) return { ok: true, status: 200, json: async () => ({ ok: true, profile: null, capital: null, alerts: null }) };
    const ok = url !== failing;
    return { ok, status: ok ? 200 : 500, json: async () => (ok ? { ok: true } : { ok: false, error: 'down' }) };
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

async function answer(beat: string) {
  window.history.replaceState(null, '', `/onboarding?beat=${beat}`);
  // The profile question keeps Next disabled until every question has been answered.
  if (beat === 'profile') {
    const state = createInitialOnboardingState('full_setup');
    saveOnboardingProgress({
      state: {
        ...state,
        profile: {
          tradedBefore: 'yes',
          experienceLevel: 'advanced',
          investingStyle: 'swing_trader',
          primaryGoal: 'manage_risk',
          preferredTimeframe: 'weekly',
          riskComfort: 'conservative',
        },
      },
      currentStep: 2,
      phase: 'questionnaire',
      savedAt: '2026-12-07T00:00:00Z',
    });
  }
  render(<OnboardingPage />);
  // By text, not role: jsdom's computed-style walk chokes on env() padding.
  fireEvent.click(await screen.findByText(/^(continue|next:|save answers$)/i));
}

const finished = () => waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
const movedTo = (beat: string) => waitFor(() => expect(window.location.search).toBe(`?beat=${beat}`));
/** Holdings and watchlist lead on to another question; the rest return home. */
const saved = (beat: string) => (beat === 'holdings' ? movedTo('watchlist') : beat === 'watchlist' ? movedTo('profile') : finished());
const writes = () => calls.map((call) => `${call.method} ${call.url}`);

describe('answering one setup question later', () => {
  it('watchlist: leaves the saved profile, alerts and holdings alone', async () => {
    await answer('watchlist');
    await movedTo('profile');
    expect(writes()).toEqual([]);
  });

  it.each([
    ['profile', 'profile'],
    ['capital', 'capital'],
    ['alerts', 'alerts'],
  ])('%s: sends only that answer', async (beat, key) => {
    await answer(beat);
    await finished();
    // The alerts answer also syncs the alert mode - part of the same answer.
    expect(writes()).toEqual(beat === 'alerts' ? ['POST /api/onboarding', 'PATCH /api/notifications'] : ['POST /api/onboarding']);
    expect(Object.keys(calls[0].body).filter((k) => k !== 'timezone')).toEqual([key]);
  });

  it('holdings: adds what was entered and never replaces the saved book', async () => {
    saveOnboardingProgress({
      state: { ...createInitialOnboardingState('full_setup'), portfolio: [{ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 }] },
      currentStep: 5,
      phase: 'questionnaire',
      savedAt: '2026-12-07T00:00:00Z',
    });
    await answer('holdings');
    await movedTo('watchlist');
    expect(writes()).toEqual(['POST /api/portfolio']);
    expect(calls[0].body).toMatchObject({ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 });
  });

  it('holdings: a refused row is not reported as saved', async () => {
    // The lot index also covers removed rows, so this refusal can mean the holding is NOT in the book.
    vi.stubGlobal('fetch', async (url: string) => ({
      ok: url !== '/api/portfolio',
      status: url === '/api/portfolio' ? 400 : 200,
      json: async () => (url === '/api/portfolio' ? { ok: false, error: 'Ticker "NVDA" is already in your portfolio.' } : { ok: true }),
    }));
    saveOnboardingProgress({
      state: { ...createInitialOnboardingState('full_setup'), portfolio: [{ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 }] },
      currentStep: 5,
      phase: 'questionnaire',
      savedAt: '2026-12-07T00:00:00Z',
    });
    await answer('holdings');
    expect(await screen.findByText(/could not save holdings for NVDA/i)).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it.each([
    ['?beat=capital&only=1&then=goal', '/goal/set'],
    ['?beat=capital&only=1', '/'],
    // Only that one word is read, so an address can never send anyone anywhere else.
    ['?beat=capital&only=1&then=https://example.com', '/'],
  ])('%s goes on to %s once it is saved', async (address, to) => {
    window.history.replaceState(null, '', `/onboarding${address}`);
    render(<OnboardingPage />);
    // Two screens: the money, then the limits.
    fireEvent.click(await screen.findByText('Continue'));
    expect(replace).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByText('Done'));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(to));
  });

  it('says so on screen when that one save fails', async () => {
    failing = '/api/onboarding';
    await answer('capital');
    expect(await screen.findByText(/could not save/i)).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it.each(['profile', 'capital', 'holdings', 'watchlist'])('Solo %s: keeps the book on this device', async (beat) => {
    configured = false;
    saveLocalHoldings([{ symbol: 'CBA.AX', quantity: 3, averageBuyPrice: 90 }]);
    saveLocalWatchlist([{ symbol: 'AMD' }]);
    await answer(beat);
    await saved(beat);
    expect(loadLocalHoldings().map((h) => h.symbol)).toEqual(['CBA.AX']);
    expect(loadLocalWatchlist().map((w) => w.symbol)).toEqual(['AMD']);
  });

  it('an old Solo Alerts link exits to the no-delivery information without changing the book', async () => {
    configured = false;
    saveLocalHoldings([{ symbol: 'CBA.AX', quantity: 3, averageBuyPrice: 90 }]);
    saveLocalWatchlist([{ symbol: 'AMD' }]);
    window.history.replaceState(null, '', '/onboarding?beat=alerts');
    render(<OnboardingPage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/account/notifications'));
    expect(screen.queryByText(/Continue without notifications/i)).toBeNull();
    expect(writes()).toEqual([]);
    expect(loadLocalHoldings().map((h) => h.symbol)).toEqual(['CBA.AX']);
    expect(loadLocalWatchlist().map((w) => w.symbol)).toEqual(['AMD']);
  });

  it('Solo holdings: a typed ticker already on this device is said to be held and keeps its saved shares and price', async () => {
    configured = false;
    saveLocalHoldings([{ symbol: 'CBA.AX', quantity: 3, averageBuyPrice: 90 }]);
    saveOnboardingProgress({
      state: {
        ...createInitialOnboardingState('full_setup'),
        portfolio: [
          { symbol: 'CBA.AX', quantity: 999, averageBuyPrice: 1 },
          { symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 },
        ],
      },
      currentStep: 5,
      phase: 'questionnaire',
      savedAt: '2026-12-07T00:00:00Z',
    });
    window.history.replaceState(null, '', '/onboarding?beat=holdings');
    render(<OnboardingPage />);
    expect(await screen.findByText('You already hold CBA.AX. Change it in Portfolio.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Shares of NVDA'), { target: { value: '5' } });
    fireEvent.click(await screen.findByText(/^continue$/i));
    await movedTo('watchlist');
    const book = loadLocalHoldings();
    expect(book.find((h) => h.symbol === 'CBA.AX')).toMatchObject({ quantity: 3, averageBuyPrice: 90 });
    expect(book.map((h) => h.symbol)).toEqual(['CBA.AX', 'NVDA']);
    expect(book.find((h) => h.symbol === 'NVDA')).toMatchObject({ quantity: 5, averageBuyPrice: 100 });
  });

  it('goes on to each next question and goes home only after the last', async () => {
    configured = false;
    await answer('holdings');
    await movedTo('watchlist');
    expect(replace).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByText(/^continue$/i));
    await movedTo('profile');
    expect(await screen.findByText(/^(save answers|choose an answer to continue)$/i)).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('Back on a single question returns home', async () => {
    window.history.replaceState(null, '', '/onboarding?beat=watchlist');
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByText(/^back$/i));
    expect(replace).toHaveBeenCalledWith('/');
  });
});
