// @vitest-environment jsdom
/**
 * The mandatory-onboarding gate releases on `onboarded: true`. It must be written only after every
 * save landed, and the user must be told what did not.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveDemoCarryover } from '@/lib/demo-carryover';
import { createInitialOnboardingState } from '@/lib/onboarding';

const updateUser = vi.fn(async () => ({ error: null }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { updateUser } }),
}));

import OnboardingPage from '@/app/onboarding/page';

type Answer = { status: number; body: unknown };
let answers: Record<string, Answer>;
const calls: string[] = [];

// Node's own `localStorage` global shadows jsdom's and is undefined without a flag.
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
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  Object.defineProperty(window, 'localStorage', { value: memoryStorage(), configurable: true });
  calls.length = 0;
  updateUser.mockClear();
  answers = {
    '/api/watchlist': { status: 200, body: { ok: true } },
    '/api/portfolio': { status: 200, body: { ok: true, inserted: 1, skipped: [] } },
  };
  updateUser.mockImplementation(async () => {
    calls.push('onboarded');
    return { error: null };
  });
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url);
    const answer = answers[url] ?? { status: 200, body: { ok: true } };
    return { ok: answer.status < 400, status: answer.status, json: async () => answer.body };
  });
  saveDemoCarryover(
    {
      ...createInitialOnboardingState('full_setup'),
      watchlist: [{ symbol: 'NVDA' }],
      portfolio: [{ symbol: 'CBA', quantity: 1, averageBuyPrice: 100 }],
    },
    '2026-12-07T00:00:00Z',
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function save() {
  render(<OnboardingPage />);
  // What came along is checked, the goal is skipped, and the last screen saves everything.
  fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
  fireEvent.click(screen.getByRole('button', { name: 'Open Home' }));
}

describe('onboarding finish', () => {
  it('marks the account onboarded only after the watchlist and portfolio are saved', async () => {
    await save();
    await waitFor(() => expect(updateUser).toHaveBeenCalled());
    const marked = calls.indexOf('onboarded');
    expect(calls.indexOf('/api/watchlist')).toBeLessThan(marked);
    expect(calls.indexOf('/api/portfolio')).toBeLessThan(marked);
  });

  it.each([
    ['/api/watchlist', /1 watchlist ticker/],
    ['/api/portfolio', /your portfolio holdings/],
  ])('does not release the gate when %s fails, and says what failed', async (url, message) => {
    answers[url] = { status: 500, body: { ok: false, error: 'down' } };
    await save();
    expect(await screen.findByText(message)).toBeTruthy();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('treats a holding the server skipped as not saved', async () => {
    answers['/api/portfolio'] = { status: 200, body: { ok: true, inserted: 0, skipped: ['CBA'] } };
    await save();
    expect(await screen.findByText(/holdings for CBA/)).toBeTruthy();
    expect(updateUser).not.toHaveBeenCalled();
  });
});
