// @vitest-environment jsdom
/** Row 424 (V9-S050): the Watchlist question replays on the names already kept, with a count. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

import OnboardingPage from '@/app/onboarding/page';

beforeEach(() => {
  const store = new Map<string, string>([['lyra.watchlist.items', JSON.stringify([{ symbol: 'NVDA' }, { symbol: 'BHP.AX' }])]]);
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));
  window.history.replaceState(null, '', '/onboarding?beat=watchlist&only=1');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('Watchlist on replay', () => {
  it('opens with the names already kept and counts them', async () => {
    render(<OnboardingPage />);
    await waitFor(() => expect(screen.getByText('Watchlist (2)')).toBeTruthy());
    expect(screen.getAllByText(/NVDA/).length).toBeGreaterThan(0);
  });
});
