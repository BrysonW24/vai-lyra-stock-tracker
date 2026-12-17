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

let kept = false;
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
  kept = false;
  calls = [];
  replace.mockClear();
  window.history.replaceState(null, '', '/onboarding');
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url !== '/api/activation' && init?.method) calls.push({ url, method: init.method, body: JSON.parse(String(init.body ?? '{}')) });
    if (!init?.method) return { ok: true, status: 200, json: async () => ({ ok: true, profile: null, capital: null, alerts: null, holdings: [] }) };
    if (url === '/api/onboarding' && kept) return { ok: true, status: 200, json: async () => ({ ok: true, keptAlertChoice: true }) };
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Skips to the alerts question, answers "My names only", then finishes on the channels screen. */
async function finishWithNamesOn() {
  render(<OnboardingPage />);
  for (let i = 0; i < 12 && !screen.queryByRole('radio', { name: /My names only/ }); i += 1) {
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fireEvent.click(await screen.findByRole('radio', { name: /My names only/ }));
  fireEvent.click(await screen.findByRole('button', { name: /Finish|Skip/ }));
}

describe('finishing setup over a saved alert choice', () => {
  it('says the alerts stayed as they were, links to Notifications, and does not save a live mode on the device', async () => {
    kept = true;
    await finishWithNamesOn();
    expect(await screen.findByText(/Your alerts stay as you left them/)).toBeTruthy();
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
    expect(screen.queryByText(/Your alerts stay as you left them/)).toBeNull();
    expect(window.localStorage.getItem('lyra.alertPrefs') ?? '').toContain('live');
  });
});
