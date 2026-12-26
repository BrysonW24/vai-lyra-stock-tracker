// @vitest-environment jsdom
// Finishing setup when the account already holds an alert choice: it is left alone, and the finish says so.

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let configured = true;
const replace = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({ auth: { updateUser: async () => ({ error: null }) } }),
}));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

import OnboardingPage from '@/app/onboarding/page';
import { createInitialOnboardingState } from '@/lib/onboarding';
import { saveOnboardingProgress } from '@/lib/onboarding-progress';

let kept: string | null = null;
let calls: { url: string; method: string; body: Record<string, unknown> }[];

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
  kept = null;
  calls = [];
  replace.mockClear();
  window.history.replaceState(null, '', '/onboarding');
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url !== '/api/activation' && init?.method) calls.push({ url, method: init.method, body: JSON.parse(String(init.body ?? '{}')) });
    if (!init?.method) return { ok: true, status: 200, json: async () => ({ ok: true, profile: null, capital: null, alerts: null, holdings: [] }) };
    if (url === '/api/onboarding' && kept) return { ok: true, status: 200, json: async () => ({ ok: true, keptAlertChoice: true, alertStatus: kept }) };
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A setup left on its channels question, before setup was five screens: "My names only" was already answered. */
async function finishWithNamesOn() {
  const blank = createInitialOnboardingState('full_setup');
  saveOnboardingProgress({
    state: { ...blank, firstQuestion: 9, completedSteps: [8], alerts: { ...blank.alerts!, portfolioRiskAlerts: true, watchlistTriggerAlerts: true, strongSetupAlerts: false, pushEnabled: false } },
    currentStep: 8, phase: 'questionnaire', savedAt: '2026-12-20T00:00:00Z',
  });
  await finish();
}
async function finish() {
  render(<OnboardingPage />);
  await screen.findByRole('heading', { level: 1, name: 'What do you own?' });
  for (const name of ['Skip', 'Skip', 'Open Home']) fireEvent.click(screen.getByRole('button', { name }));
}

describe('finishing setup over a saved alert choice', () => {
  it.each([
    ['Alerts off', /Your alerts are still off, as you left them/],
    ['Briefs only', /You are still on briefs only, as you set it/],
    ['Alerts on', /Your alerts stay as you set them/],
  ])('with a saved %s it says so, links to Notifications, and saves no live mode on the device', async (word, sentence) => {
    kept = word;
    await finishWithNamesOn();
    expect(await screen.findByText(sentence)).toBeTruthy();
    expect(screen.getByText('You can change this in Notifications.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Notifications' }).getAttribute('href')).toBe('/account/notifications');
    expect(replace).not.toHaveBeenCalled();
    expect(calls.find((call) => call.url === '/api/onboarding')?.body.firstAlerts).toBe(true);
    expect(window.localStorage.getItem('lyra.alertPrefs') ?? '').not.toContain('"live"');
    fireEvent.click(screen.getByRole('button', { name: 'Go to Home' }));
    expect(replace).toHaveBeenCalledWith('/');
  });

  it('a new account goes straight Home with no notice, and its device mode is saved as before', async () => {
    await finishWithNamesOn();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(screen.queryByText(/as you left them|as you set them/)).toBeNull();
    expect(window.localStorage.getItem('lyra.alertPrefs') ?? '').toContain('live');
  });

  it('a new setup asks nothing about alerts, so it sends no choice and changes none', async () => {
    kept = 'Alerts off';
    await finish();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(calls.filter((call) => 'alerts' in call.body || 'firstAlerts' in call.body)).toEqual([]);
    expect(window.localStorage.getItem('lyra.alertPrefs')).toBeNull();
  });
});

describe('the detailed alerts step over a saved choice', () => {
  const open = () => {
    window.history.replaceState(null, '', '/onboarding?beat=alerts&only=1');
    render(<OnboardingPage />);
  };
  const flip = async () => {
    fireEvent.click(await screen.findByRole('switch', { name: /Strong setup/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  };
  const accountMode = () => calls.filter((call) => call.url === '/api/notifications' && 'alertMode' in ((call.body.preferences as Record<string, unknown>) ?? {}));

  it.each([
    ['Alerts off', /Your alerts are still off, as you left them/],
    ['Briefs only', /You are still on briefs only, as you set it/],
  ])('a saved %s account that turns names on is not switched to live, and is told', async (word, sentence) => {
    kept = word;
    open();
    await flip();
    expect(await screen.findByText(sentence)).toBeTruthy();
    expect(calls.find((call) => call.url === '/api/onboarding')?.body.alerts).toBeTruthy();
    expect(accountMode()).toEqual([]);
    expect(replace).not.toHaveBeenCalled();
  });

  it('an account with no saved choice still sends its mode, and goes Home', async () => {
    open();
    await flip();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(accountMode().length).toBeGreaterThan(0);
  });
});
