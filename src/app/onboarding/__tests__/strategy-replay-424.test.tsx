// @vitest-environment jsdom
/** Row 424 (V9-S050): the Strategy question replays on the strategy already chosen, kept on this device. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

import OnboardingPage from '@/app/onboarding/page';

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, strategy: { strategyId: 'trend-continuation', overrides: {} } });
  window.history.replaceState(null, '', '/onboarding?beat=strategy&only=1');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('Strategy on replay', () => {
  it('opens on the strategy that was chosen, not the standard one', async () => {
    render(<OnboardingPage />);
    await waitFor(() => expect(screen.getAllByText(/Trend Continuation/).length).toBeGreaterThan(0));
    expect(screen.queryByText(/Until then it uses its standard one, Oversold Recovery/)).toBeNull();
  });
});
