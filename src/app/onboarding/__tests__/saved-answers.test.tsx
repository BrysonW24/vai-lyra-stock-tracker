// @vitest-environment jsdom
/**
 * Re-opening the single profile question showed a blank or pre-filled form rather than what was
 * saved, so tapping Next wrote something the person never chose over their answers.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const configured = vi.hoisted(() => ({ value: false }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured.value,
  createSupabaseBrowserClient: () => null,
}));

import OnboardingPage from '@/app/onboarding/page';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';

const pressed = (name: string) => screen.getByText(name, { selector: 'button' }).getAttribute('aria-pressed');

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
    },
  });
  window.history.replaceState(null, '', '/onboarding?beat=profile');
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, addEventListener() {}, removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  configured.value = false;
  window.history.replaceState(null, '', '/');
});

describe('re-opening the profile question', () => {
  it('Solo: shows the answers kept on this device', async () => {
    saveOnboardingSummary({
      onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0,
      experienceLevel: 'advanced', riskComfort: 'conservative',
    });
    render(<OnboardingPage />);
    await screen.findByText('Conservative', { selector: 'button' });
    expect(pressed('Advanced')).toBe('true');
    expect(pressed('Conservative')).toBe('true');
    expect(pressed('Balanced')).toBe('false');
  });

  it('signed in: shows the answers saved on the account', async () => {
    configured.value = true;
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, profile: { tradedBefore: 'yes', riskComfort: 'aggressive', preferredTimeframe: 'weekly' } }),
    }));
    render(<OnboardingPage />);
    await screen.findByText('Aggressive', { selector: 'button' });
    expect(pressed('Aggressive')).toBe('true');
    // None of the pictures says "Weekly", so the saved answer is written out and no picture is chosen for the reader.
    expect(screen.getByText('Your saved answer: Weekly.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Years/ }).getAttribute('aria-pressed')).toBe('false');
  });
});
