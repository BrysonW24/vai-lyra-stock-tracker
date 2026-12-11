// @vitest-environment jsdom
/** Row 424 (V9-S050): the Markets question replays on the saved answers, counts what is chosen, and asks once before losing a change. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

import OnboardingPage from '@/app/onboarding/page';

beforeEach(() => {
  const store = new Map<string, string>([['lyra.preferences.v1', JSON.stringify({ capTiers: ['small', 'mid'] })]]);
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));
  window.history.replaceState(null, '', '/onboarding?beat=markets&only=1');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('Markets on replay', () => {
  it('opens with the saved company sizes ticked and says how many are chosen', async () => {
    render(<OnboardingPage />);
    await waitFor(() => expect(screen.getByRole('status', { name: '' }).textContent).toContain('2 of'));
    const boxes = screen.getAllByRole('checkbox').filter((b) => (b as HTMLInputElement).checked);
    expect(boxes).toHaveLength(2);
  });

  it('warns before the page is left with an unsaved change, and not before', async () => {
    render(<OnboardingPage />);
    await waitFor(() => screen.getByText(/2 of/));
    const quiet = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);
    fireEvent.click(screen.getAllByRole('checkbox').find((b) => !(b as HTMLInputElement).checked)!);
    const asked = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(asked);
    expect(asked.defaultPrevented).toBe(true);
  });
});
