// @vitest-environment jsdom
/**
 * V5B-122: on the live site every "Change my setup" row did nothing on tap. The rows were client-side
 * links from /onboarding?replay=1 to /onboarding?beat=<beat>&only=1, the same page with a new query,
 * so the page stayed mounted, never re-read its address, and kept the list on screen. Only a fresh
 * load of that address opened the question.
 *
 * Pinned here: every row is a full page load (a plain link, never a client-side route link), and
 * each row's address, loaded fresh, opens its own question and saves the answer.
 */
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalWatchlist, saveLocalWatchlist } from '@/lib/local-watchlist';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';
import { CHANGE_SETUP_HREF } from '@/lib/onboarding-beat';

let configured = false;
const replace = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({ auth: { updateUser: async () => ({ error: null }) } }),
}));
// A client-side route link is marked, so a row that moves client-side (the V5B-122 bug) is caught.
vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: ReactNode; prefetch?: boolean; className?: string }) => (
    <a data-client-link="" href={href} {...rest}>
      {children}
    </a>
  ),
}));

import OnboardingPage from '@/app/onboarding/page';

const writes: string[] = [];
const bodies: Record<string, unknown>[] = [];

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  configured = false;
  writes.length = 0;
  bodies.length = 0;
  replace.mockClear();
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method !== 'GET') {
      writes.push(`${method} ${url}`);
      if (url === '/api/onboarding') bodies.push(JSON.parse(String(init?.body ?? '{}')));
    }
    const body = method === 'GET' && url === '/api/onboarding' ? { ok: true, profile: null, capital: null, alerts: null, baseCurrency: null } : { ok: true };
    return { ok: true, status: 200, json: async () => body };
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

/** What the browser does on a full load of a row's address: a fresh page at that address. */
const load = (href: string) => {
  cleanup();
  window.history.replaceState(null, '', href);
  return render(<OnboardingPage />);
};
const saved = async (label: string) => {
  fireEvent.click(screen.getByRole('button', { name: label }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
};

describe('"Change my setup" rows (V5B-122)', () => {
  it('every row (all of them) is a full page load, never a client-side move that leaves the list on screen', async () => {
    configured = true;
    load(CHANGE_SETUP_HREF);
    await screen.findByRole('heading', { level: 1, name: 'Change my setup' });
    const rows = within(screen.getByRole('list')).getAllByRole('link');
    const hrefs = rows.map((row) => row.getAttribute('href'));
    // Every row, however many the menu offers, opens one question on its own.
    for (const href of hrefs) expect(href).toMatch(/^\/onboarding\?beat=[a-z]+&only=1$/);
    for (const beat of ['holdings', 'watchlist', 'markets', 'profile', 'strategy', 'capital', 'alerts']) expect(hrefs).toContain(`/onboarding?beat=${beat}&only=1`);
    for (const row of rows) {
      expect(row.hasAttribute('data-client-link')).toBe(false);
      expect(row.className).toContain('min-h-11');
    }
  });

  it('What you own opens the holdings question and saves', async () => {
    saveLocalHoldings([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5 }]);
    load('/onboarding?beat=holdings&only=1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Add your holdings.' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Change my setup' })).toBeNull();
    await saved('Continue');
    expect(loadLocalHoldings().map((holding) => holding.symbol)).toEqual(['BHP.AX']);
  });

  it('Names to watch opens the watchlist question and saves', async () => {
    saveLocalWatchlist([{ symbol: 'NVDA', targetBuyPrice: 125, targetSignalScore: 60 }]);
    load('/onboarding?beat=watchlist&only=1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Add your watchlist.' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Change my setup' })).toBeNull();
    await saved('Continue');
    expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['NVDA']);
  });

  it('Markets and company sizes opens the market question and saves, keeping the saved watchlist', async () => {
    saveLocalWatchlist([{ symbol: 'NVDA', targetBuyPrice: 125, targetSignalScore: 60 }]);
    load('/onboarding?beat=markets&only=1');
    expect(await screen.findByRole('heading', { level: 1, name: 'This is your market universe.' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Change my setup' })).toBeNull();
    await saved('Continue');
    expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['NVDA']);
  });

  it('How you pick a name opens the strategy question and saves the chosen answer to the account', async () => {
    configured = true;
    load('/onboarding?beat=strategy&only=1');
    expect(await screen.findByRole('heading', { level: 1, name: 'How often will you trade?' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Change my setup' })).toBeNull();
    for (const answer of ['Weekly', 'Balanced', 'Ride momentum', 'Some']) fireEvent.click(screen.getByRole('button', { name: answer }));
    expect(screen.getByRole('heading', { name: 'Oversold Recovery' })).toBeTruthy();
    expect(bodies).toEqual([]);
    await saved('Use this');
    await waitFor(() => expect(bodies.some((body) => body.strategy != null)).toBe(true));
  });

  it('Goal and risk opens on the saved answers and saves a changed one', async () => {
    saveOnboardingSummary({
      onboarded: true,
      tradedBefore: 'no',
      portfolioCount: 0,
      watchlistCount: 0,
      profile: {
        tradedBefore: 'no',
        beginnerMotivation: 'grow_savings',
        beginnerKnowledge: 'scratch',
        beginnerInvolvement: 'guide_me',
        beginnerLearningStyle: 'plain_english',
        beginnerHorizon: 'few_months',
      },
    } as Parameters<typeof saveOnboardingSummary>[0]);
    load('/onboarding?beat=profile&only=1');
    expect(await screen.findByRole('heading', { level: 1, name: 'A few questions about you' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Change my setup' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /Build extra income/ }));
    await saved('Save answers');
    expect(loadOnboardingSummary()?.profile?.beginnerMotivation).toBe('extra_income');
  });

  it('Money to invest opens on the saved figure and saves a changed one', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'AUD', cashAvailable: 25000 } });
    load('/onboarding?beat=capital&only=1');
    expect(await screen.findByRole('heading', { level: 1, name: 'How much to invest?' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Change my setup' })).toBeNull();
    const cash = (await screen.findByLabelText(/^Cash available/)) as HTMLInputElement;
    expect(cash.value).toBe('A$25,000');
    fireEvent.change(cash, { target: { value: '30000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(loadOnboardingSummary()?.capital?.cashAvailable).toBe(25000);
    await saved('Done');
    expect(loadOnboardingSummary()?.capital).toEqual({ baseCurrency: 'AUD', cashAvailable: 30000 });
  });

  it('Alerts opens the alerts question and finishes', async () => {
    configured = true;
    load('/onboarding?beat=alerts&only=1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Review your notification options.' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Change my setup' })).toBeNull();
    await saved('Continue');
  });
});
