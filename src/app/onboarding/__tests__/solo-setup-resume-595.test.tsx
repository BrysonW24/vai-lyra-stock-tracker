// @vitest-environment jsdom
/**
 * Row 595 (walk V9-S018): on Solo home the "New here?" card's "Set up my console" looked dead when
 * this device already held a setup checkpoint: the button went to plain /onboarding, and an old
 * finished-phase checkpoint sent the page straight back home. The button now asks to resume
 * (?resume=1), and a checkpoint on a device whose setup is not marked done opens the questions:
 * where the reader left off, or the first question when the checkpoint is from the old ending.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialOnboardingState } from '@/lib/onboarding';
import { saveOnboardingProgress } from '@/lib/onboarding-progress';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';

let configured = true;
const replace = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({ auth: { updateUser: async () => ({ error: null }) } }),
}));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

import OnboardingPage from '@/app/onboarding/page';
import { GettingStartedBanner } from '@/components/GettingStartedBanner';

type Call = { url: string; method: string; body: Record<string, unknown> };
let calls: Call[];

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
  calls = [];
  replace.mockClear();
  window.history.replaceState(null, '', '/onboarding');
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url !== '/api/activation' && init?.method) {
      calls.push({ url, method: init.method, body: JSON.parse(String(init.body ?? '{}')) });
    }
    // Nothing saved yet: this is a first run.
    if (!init?.method) return { ok: true, status: 200, json: async () => ({ ok: true, profile: null, capital: null, alerts: null, holdings: [] }) };
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sent = (url: string) => calls.filter((call) => call.url === url);
const counter = () => screen.getByText(/^Setup · \d+\/\d+$/).textContent;


describe('"Set up my console" on Solo (row 595)', () => {
  it('asks to resume setup, so the middleware does not bounce it', async () => {
    configured = false;
    render(<GettingStartedBanner />);
    const link = await screen.findByRole('link', { name: /Set up my console/ });
    expect(link.getAttribute('href')).toBe('/onboarding?resume=1');
  });

  it('opens the first question, not home, from an old finished-phase checkpoint on a device not set up', async () => {
    configured = false;
    window.history.replaceState(null, '', '/onboarding?resume=1');
    saveOnboardingProgress({ state: createInitialOnboardingState('full_setup'), currentStep: 8, phase: 'homescreen', savedAt: '2026-12-01T00:00:00Z' });
    render(<OnboardingPage />);
    expect(await screen.findByText('Setup · 1/7')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Skip for now' })).toBeTruthy();
  });

  it('resumes at the saved question', async () => {
    configured = false;
    window.history.replaceState(null, '', '/onboarding?resume=1');
    saveOnboardingProgress({ state: createInitialOnboardingState('full_setup'), currentStep: 4, phase: 'questionnaire', savedAt: '2026-12-01T00:00:00Z' });
    render(<OnboardingPage />);
    expect(await screen.findByText('Setup · 3/7')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('still goes home from that checkpoint once the device setup is marked done', async () => {
    configured = false;
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0 });
    saveOnboardingProgress({ state: createInitialOnboardingState('full_setup'), currentStep: 8, phase: 'homescreen', savedAt: '2026-12-01T00:00:00Z' });
    render(<OnboardingPage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  });
});
