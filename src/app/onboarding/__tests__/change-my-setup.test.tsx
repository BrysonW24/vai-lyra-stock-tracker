// @vitest-environment jsdom
/**
 * "Change my setup" (board row 465, audit V4-147): `/onboarding?replay=1` lets someone who has
 * finished setup change ONE answer. It never opens the whole questionnaire, whose blank defaults
 * and example names would be written over what they saved.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { CHANGE_SETUP_HREF } from '@/lib/onboarding-beat';

let configured = false;

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({ auth: { updateUser: async () => ({ error: null }) } }),
}));

import OnboardingPage from '@/app/onboarding/page';
import { ProductTour } from '@/components/ProductTour';

const writes: string[] = [];

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  configured = false;
  writes.length = 0;
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') writes.push(`${init.method} ${url}`);
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  });
  window.history.replaceState(null, '', CHANGE_SETUP_HREF);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('/onboarding?replay=1', () => {
  it('is the address the "Change my setup" buttons use', () => {
    expect(CHANGE_SETUP_HREF).toBe('/onboarding?replay=1');
  });

  it('offers each question on its own, as 44px rows, and shows no example names', async () => {
    saveLocalHoldings([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5 }]);
    const { container } = render(<OnboardingPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Change my setup' })).toBeTruthy();
    const rows = within(screen.getByRole('list')).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      '/onboarding?beat=holdings&only=1',
      '/onboarding?beat=watchlist&only=1',
      '/onboarding?beat=markets&only=1',
      '/onboarding?beat=profile&only=1',
      '/onboarding?beat=strategy&only=1',
      '/onboarding?beat=capital&only=1',
    ]);
    for (const row of rows) expect(row.className).toContain('min-h-11');
    expect(screen.getByRole('link', { name: /Back to Lyra/ }).className).toContain('min-h-11');
    // The questionnaire's example book (NVDA, AAPL, MSFT / AMD, META, CRWD) is not theirs.
    expect(container.textContent).not.toMatch(/NVDA|AAPL|MSFT|AMD|META|CRWD/);
  });

  it('opening it writes nothing and leaves the saved book alone', async () => {
    saveLocalHoldings([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5 }]);
    render(<OnboardingPage />);
    await screen.findByRole('heading', { level: 1, name: 'Change my setup' });
    expect(loadLocalHoldings().map((holding) => holding.symbol)).toEqual(['BHP.AX']);
    expect(writes).toEqual([]);
    expect(window.localStorage.getItem('lyra.onboarding.progress')).toBeNull();
    expect(window.localStorage.getItem('lyra.tourSeen')).toBe('true');
    cleanup();
    render(<ProductTour />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers the alerts question only where alerts are delivered', async () => {
    configured = true;
    render(<OnboardingPage />);
    await screen.findByRole('heading', { level: 1, name: 'Change my setup' });
    expect(screen.getByRole('link', { name: /Alerts/ }).getAttribute('href')).toBe('/onboarding?beat=alerts&only=1');
  });
});
