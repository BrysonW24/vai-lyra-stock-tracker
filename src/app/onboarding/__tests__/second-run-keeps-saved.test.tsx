// @vitest-environment jsdom
/**
 * Running setup a second time must never destroy what is saved (board row 494).
 *
 * The questionnaire starts every run from blanks. Its finish step used to write those blanks as the
 * truth: the device's book and watchlist were replaced by the questionnaire's (often empty) lists,
 * the saved answers and money figures by this run's defaults, the alert mode by the default one, and
 * on an account the whole book by whatever was typed. Each test below finishes a second run and
 * reads what is left.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadAlertPrefs, saveAlertPrefsOnDevice } from '@/lib/alert-prefs';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalWatchlist, saveLocalWatchlist } from '@/lib/local-watchlist';
import { createInitialOnboardingState, type OnboardingState } from '@/lib/onboarding';
import { saveOnboardingProgress } from '@/lib/onboarding-progress';
import { loadOnboardingSummary, saveOnboardingSummary, type OnboardingSummary } from '@/lib/onboarding-summary';

let configured = false;
/** Whether the signed-in account carries the "finished setup" mark. */
let accountOnboarded = false;
const updateUser = vi.fn(async () => ({ error: null }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({
    auth: {
      updateUser,
      getSession: async () => ({ data: { session: { user: { user_metadata: { onboarded: accountOnboarded } } } } }),
    },
  }),
}));

import OnboardingPage from '@/app/onboarding/page';

interface Write {
  method: string;
  url: string;
  body: Record<string, unknown>;
}
const writes: Write[] = [];
/** What GET /api/onboarding answers: the account's saved profile. */
let savedProfile: Record<string, unknown> | null = null;

const SAVED: OnboardingSummary = {
  onboarded: true,
  tradedBefore: 'yes',
  portfolioCount: 2,
  watchlistCount: 1,
  experienceLevel: 'advanced',
  riskComfort: 'conservative',
  profile: { tradedBefore: 'yes', experienceLevel: 'advanced', riskComfort: 'conservative' },
  capital: { baseCurrency: 'NZD', cashAvailable: 25000 },
};
const BOOK = [
  { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5 },
  { symbol: 'CBA.AX', quantity: 3, averageBuyPrice: 90 },
];

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  configured = false;
  accountOnboarded = false;
  savedProfile = null;
  writes.length = 0;
  updateUser.mockClear();
  document.cookie = 'lyra_onboarded=; path=/; max-age=0';
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method !== 'GET') writes.push({ method, url, body: JSON.parse(String(init?.body ?? '{}')) });
    const body = method === 'GET' && url === '/api/onboarding' ? { ok: true, profile: savedProfile } : { ok: true, inserted: 1, skipped: [] };
    return { ok: true, status: 200, json: async () => body };
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

/** Opens the questionnaire on its last step with `typed` as everything this run entered, and finishes it. */
async function finishRun(typed: Partial<OnboardingState> = {}) {
  saveOnboardingProgress({
    state: { ...createInitialOnboardingState('full_setup'), completedSteps: [1, 2, 3, 4, 5, 6, 7, 8], ...typed },
    currentStep: 9,
    phase: 'questionnaire',
    savedAt: '2026-12-10T00:00:00Z',
  });
  window.history.replaceState(null, '', '/onboarding?replay=1');
  render(<OnboardingPage />);
  fireEvent.click(await screen.findByText('Open command centre'));
}
const finishedOnDevice = () => waitFor(() => expect(document.cookie).toContain('lyra_onboarded=1'));
const finishedOnAccount = () => waitFor(() => expect(updateUser).toHaveBeenCalled());
const to = (url: string) => writes.filter((write) => write.url === url);

describe('a second run of setup on a device (Solo)', () => {
  beforeEach(() => {
    saveLocalHoldings(BOOK);
    saveLocalWatchlist([{ symbol: 'AMD' }]);
    saveOnboardingSummary(SAVED);
    saveAlertPrefsOnDevice({ mode: 'quiet' });
  });

  it('finished with nothing typed: the saved book of two holdings and the watchlist survive', async () => {
    await finishRun();
    await finishedOnDevice();
    expect(loadLocalHoldings()).toEqual(BOOK);
    expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['AMD']);
  });

  it('finished with one holding typed: the book ends with three', async () => {
    await finishRun({ portfolio: [{ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 }] });
    await finishedOnDevice();
    expect(loadLocalHoldings().map((holding) => holding.symbol)).toEqual(['BHP.AX', 'CBA.AX', 'NVDA']);
    expect(loadOnboardingSummary()?.portfolioCount).toBe(3);
  });

  it('finished with one watchlist name typed: it is added to the saved list', async () => {
    await finishRun({ watchlist: [{ symbol: 'MSFT' }] });
    await finishedOnDevice();
    expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['AMD', 'MSFT']);
  });

  it('finished with nothing answered: the saved answers, money figures and alert mode are unchanged', async () => {
    await finishRun();
    await finishedOnDevice();
    const summary = loadOnboardingSummary();
    expect(summary?.profile).toEqual(SAVED.profile);
    expect(summary?.experienceLevel).toBe('advanced');
    expect(summary?.riskComfort).toBe('conservative');
    expect(summary?.capital).toEqual(SAVED.capital);
    expect(summary?.portfolioCount).toBe(2);
    expect(loadAlertPrefs().mode).toBe('quiet');
  });

  it('one question answered this run changes that answer and keeps the others', async () => {
    await finishRun({ profile: { riskComfort: 'aggressive' } });
    await finishedOnDevice();
    expect(loadOnboardingSummary()?.profile).toEqual({ tradedBefore: 'yes', experienceLevel: 'advanced', riskComfort: 'aggressive' });
    expect(loadOnboardingSummary()?.capital).toEqual(SAVED.capital);
  });
});

describe('a first run on a device', () => {
  it('keeps holdings added while looking around, when setup is finished with nothing typed', async () => {
    saveLocalHoldings(BOOK);
    await finishRun();
    await finishedOnDevice();
    expect(loadLocalHoldings()).toEqual(BOOK);
  });

  it('still saves what was entered', async () => {
    await finishRun({ portfolio: [{ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 }], profile: { riskComfort: 'balanced' }, capital: { baseCurrency: 'AUD' } });
    await finishedOnDevice();
    expect(loadLocalHoldings().map((holding) => holding.symbol)).toEqual(['NVDA']);
    expect(loadOnboardingSummary()).toMatchObject({ onboarded: true, portfolioCount: 1, riskComfort: 'balanced', capital: { baseCurrency: 'AUD' } });
    // Solo delivers nothing in the background, and a first run says so.
    expect(loadAlertPrefs().mode).toBe('muted');
  });
});

describe('a second run of setup on an account', () => {
  beforeEach(() => {
    configured = true;
    accountOnboarded = true;
    savedProfile = { riskComfort: 'conservative', experienceLevel: 'advanced' };
    saveAlertPrefsOnDevice({ mode: 'muted' });
  });

  it('finished with nothing typed: no holdings, answers or alert choices are sent, and the alert mode stays', async () => {
    await finishRun();
    await finishedOnAccount();
    expect(to('/api/portfolio')).toEqual([]);
    expect(to('/api/onboarding')).toEqual([]);
    expect(to('/api/notifications')).toEqual([]);
    expect(loadAlertPrefs().mode).toBe('muted');
  });

  it('finished with one holding typed: only that holding is sent, to the endpoint that adds', async () => {
    await finishRun({ portfolio: [{ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 }] });
    await finishedOnAccount();
    expect(to('/api/portfolio')).toHaveLength(1);
    expect(to('/api/portfolio')[0].method).toBe('PUT');
    expect((to('/api/portfolio')[0].body.holdings as unknown[]).length).toBe(1);
    expect(to('/api/onboarding')).toEqual([]);
  });

  it('one question answered: only that answer is sent, with no blanks, money or alert defaults', async () => {
    await finishRun({ profile: { riskComfort: 'aggressive', experienceLevel: undefined } });
    await finishedOnAccount();
    expect(to('/api/onboarding')).toHaveLength(1);
    const body = to('/api/onboarding')[0].body;
    expect(body.profile).toEqual({ riskComfort: 'aggressive' });
    expect(body.capital).toBeUndefined();
    expect(body.alerts).toBeUndefined();
    expect(body.strategy).toBeUndefined();
    expect(body.completionPct).toBeUndefined();
    expect(loadAlertPrefs().mode).toBe('muted');
  });

  it('is recognised by the saved answers alone, when the session does not carry the mark', async () => {
    accountOnboarded = false;
    await finishRun();
    await finishedOnAccount();
    expect(to('/api/onboarding')).toEqual([]);
  });
});

describe('a first run on an account', () => {
  it('still saves the answers, money and alert choices it shows', async () => {
    configured = true;
    await finishRun({ profile: { riskComfort: 'balanced' }, capital: { baseCurrency: 'AUD' } });
    await finishedOnAccount();
    const body = to('/api/onboarding')[0].body;
    expect(body.profile).toEqual({ riskComfort: 'balanced' });
    expect(body.capital).toEqual({ baseCurrency: 'AUD' });
    expect(body.alerts).toBeTruthy();
    expect(body.strategy).toBeTruthy();
    expect(typeof body.completionPct).toBe('number');
  });
});
