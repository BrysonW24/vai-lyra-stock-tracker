// @vitest-environment jsdom
/**
 * A new account opened after a look around (join-in-five-v3.html, frame 3e). Setup shows the holdings it already has from
 * this device before it saves them, and skipping it never drops what was brought.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalWatchlist, saveLocalWatchlist } from '@/lib/local-watchlist';
import { createInitialOnboardingState } from '@/lib/onboarding';
import { loadOnboardingProgress, saveOnboardingProgress } from '@/lib/onboarding-progress';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const updateUser = vi.fn(async () => ({ error: null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({
    auth: { updateUser, getSession: async () => ({ data: { session: { user: { user_metadata: {} } } } }) },
  }),
}));

import OnboardingPage from '@/app/onboarding/page';

type Sent = Record<string, unknown> & { symbol: string };
let holdings: Sent[] | null;
let names: Sent[];
/** Codes the account turns down, as it does one it cannot find. */
let refused: string[];
/** Codes it could not look up just now: the same answer, with no word that it is a refusal. */
let failing: string[];

beforeEach(() => {
  installMemoryStorage();
  holdings = null;
  names = [];
  refused = [];
  failing = [];
  updateUser.mockClear();
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url === '/api/portfolio' && init?.method === 'PUT') holdings = body.holdings;
    if (url === '/api/watchlist' && init?.method === 'POST') names.push(body);
    if (url === '/api/portfolio' && !init?.method) return { ok: true, status: 200, json: async () => ({ ok: true, held: [] }) };
    if (url === '/api/watchlist' && refused.includes(body.symbol)) return { ok: false, status: 400, json: async () => ({ ok: false, error: 'Not found.', refused: true }) };
    if (url === '/api/watchlist' && failing.includes(body.symbol)) return { ok: false, status: 400, json: async () => ({ ok: false, error: 'Lyra could not look up that name, try again.' }) };
    const asked: string[] = url === '/api/portfolio' ? body.holdings.map((sent: Sent) => sent.symbol) : [];
    const [skipped, added] = [asked.filter((symbol) => refused.includes(symbol)), asked.filter((symbol) => !refused.includes(symbol))];
    return { ok: true, status: 200, json: async () => ({ ok: true, profile: null, baseCurrency: null, skipped, added, alreadyHeld: [] }) };
  });
  window.history.replaceState(null, '', '/onboarding');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = 'lyra_onboarded=; path=/; max-age=0';
  document.cookie = 'lyra_demo=; path=/; max-age=0';
});

// Made-up companies, on the ASX by their codes.
const FOUR = ['AAA.AX', 'BBB.AX', 'CCC.AX', 'DDD.AX'].map((symbol, i) => ({ symbol, quantity: 10 * (i + 1), averageBuyPrice: 20 + i, purchaseDate: '2025-02-03' }));
// The kit keeps the last two words of a line together with a no-break space.
const page = () => document.body.textContent?.replace(/\u00a0/g, ' ') ?? '';
const bar = () => screen.getByRole('progressbar', { name: 'Setup' }).getAttribute('aria-valuetext');
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('a new account with holdings and names kept on this device', () => {
  beforeEach(() => {
    saveLocalHoldings(FOUR);
    saveLocalWatchlist([{ symbol: 'EEE' }, { symbol: 'FFF' }]);
  });

  it('shows the holdings first, says where they came from, and saves them only on "These are mine"', async () => {
    render(<OnboardingPage />);
    expect(await screen.findByRole('heading', { level: 1, name: '4 holdings found' })).toBeTruthy();
    expect(page()).toContain('From your look around');
    expect(bar()).toBe('3 of 5');
    expect(holdings).toBeNull();
    press('These are mine');
    await waitFor(() => expect(bar()).toBe('4 of 5'));
    expect(holdings?.map((sent) => [sent.symbol, sent.quantity])).toEqual([['AAA.AX', 10], ['BBB.AX', 20], ['CCC.AX', 30], ['DDD.AX', 40]]);
    holdings = null;
    press('Skip');
    expect(await screen.findByRole('heading', { level: 1, name: 'Your 4 holdings are in' })).toBeTruthy();
    press('Open Home');
    await waitFor(() => expect(updateUser).toHaveBeenCalled());
    // Saved once: finishing does not send them again.
    expect(holdings).toBeNull();
    expect(names.map((sent) => sent.symbol)).toEqual(['EEE', 'FFF']);
  });

  it('Skip still saves what was brought, and only the rest waits on Home', async () => {
    render(<OnboardingPage />);
    await screen.findByRole('heading', { level: 1, name: '4 holdings found' });
    press('Skip');
    press('Skip');
    press('Open Home');
    await waitFor(() => expect(updateUser).toHaveBeenCalled());
    expect(holdings?.map((sent) => [sent.symbol, sent.quantity])).toEqual([['AAA.AX', 10], ['BBB.AX', 20], ['CCC.AX', 30], ['DDD.AX', 40]]);
    expect(names.map((sent) => sent.symbol)).toEqual(['EEE', 'FFF']);
    const waiting = loadOnboardingSummary()?.skipped ?? [];
    expect(waiting).toEqual(expect.arrayContaining(['profile', 'strategy', 'capital', 'alerts']));
    for (const had of ['holdings', 'watchlist', 'markets']) expect(waiting).not.toContain(had);
  });

  it('a holding the account refuses at the end can be gone back to and removed, so nobody is kept in setup', async () => {
    refused = ['BBB.AX'];
    render(<OnboardingPage />);
    await screen.findByRole('heading', { level: 1, name: '4 holdings found' });
    press('Skip');
    press('Skip');
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    // Skip has sent nothing, so nothing is said to be in.
    expect(screen.getByRole('heading', { level: 1 }).textContent?.replace(/\u00a0/g, ' ')).toBe('Your 4 holdings');
    await waitFor(() => expect(page()).toContain('Not saved yet'));
    press('Open Home');
    expect((await screen.findByRole('alert')).textContent).toContain('BBB.AX');
    expect(updateUser).not.toHaveBeenCalled();
    // The other three are in.
    await waitFor(() => expect(page()).toContain('1 not saved yet'));
    press('Back');
    press('Fix one');
    press('Remove BBB.AX');
    press('Skip');
    press('Skip');
    press('Open Home');
    await waitFor(() => expect(updateUser).toHaveBeenCalled());
  });

  it('a watched name that could not be looked up is never dropped: the finish waits, and sends it again', async () => {
    failing = ['EEE'];
    render(<OnboardingPage />);
    await screen.findByRole('heading', { level: 1, name: '4 holdings found' });
    press('These are mine');
    await waitFor(() => expect(bar()).toBe('4 of 5'));
    press('Skip');
    for (const press1 of [1, 2]) {
      names = [];
      press('Open Home');
      await waitFor(() => expect(names.map((sent) => sent.symbol)).toContain('EEE'));
      const said = (await screen.findByRole('alert')).textContent;
      expect(said, `press ${press1}`).toContain('We could not save 1 watchlist ticker.');
      expect(said).not.toContain('left out');
      expect(updateUser).not.toHaveBeenCalled();
    }
    failing = [];
    press('Open Home');
    await waitFor(() => expect(updateUser).toHaveBeenCalled());
    expect(names.map((sent) => sent.symbol)).toContain('EEE');
  });

  it('a watched name the account refuses is said once, and the next press goes on without it', async () => {
    refused = ['EEE'];
    render(<OnboardingPage />);
    await screen.findByRole('heading', { level: 1, name: '4 holdings found' });
    press('These are mine');
    await waitFor(() => expect(bar()).toBe('4 of 5'));
    press('Skip');
    press('Open Home');
    expect((await screen.findByRole('alert')).textContent).toContain('Lyra could not add EEE to your watchlist, so it was left out.');
    expect(updateUser).not.toHaveBeenCalled();
    press('Open Home');
    await waitFor(() => expect(updateUser).toHaveBeenCalled());
  });
});

describe('a new account that brought less, or nothing', () => {
  it('names only: it asks what you own, and the names are saved at the end', async () => {
    saveLocalWatchlist([{ symbol: 'EEE' }]);
    render(<OnboardingPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'What do you own?' })).toBeTruthy();
    press('Skip');
    press('Skip');
    press('Open Home');
    await waitFor(() => expect(updateUser).toHaveBeenCalled());
    expect([holdings, names.map((sent) => sent.symbol)]).toEqual([null, ['EEE']]);
    expect(loadOnboardingSummary()?.skipped).toContain('holdings');
    expect(loadOnboardingSummary()?.skipped).not.toContain('watchlist');
  });

  it('nothing on this device: it asks what you own', async () => {
    render(<OnboardingPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'What do you own?' })).toBeTruthy();
    expect(screen.queryByText('From your look around')).toBeNull();
  });
});

// Lyra-check-a's read of #1693: finishing setup on Look around dropped a score trigger already set on a watched name.
describe('setup on Look around, with a score trigger already set on a watched name', () => {
  beforeEach(() => {
    // What Production gives a visitor: the database is configured, and the tour's cookie is set.
    document.cookie = 'lyra_demo=1; path=/';
    saveLocalWatchlist([{ symbol: 'EEE', targetBuyPrice: 90, targetSignalScore: 70, notes: 'after results' }]);
  });

  it('a new setup starts from the device row, score trigger included', async () => {
    render(<OnboardingPage />);
    await waitFor(() => expect(loadOnboardingProgress()?.state.watchlist).toEqual([
      expect.objectContaining({ symbol: 'EEE', targetBuyPrice: 90, targetSignalScore: 70, notes: 'after results' }),
    ]));
  });

  it('finishing keeps the score trigger, the price level and the note on this device', async () => {
    // A setup left on its last screen, whose own row for the name never knew the score.
    saveOnboardingProgress({
      state: { ...createInitialOnboardingState('full_setup'), completedSteps: [1, 2, 3, 4, 5, 6, 7, 8], watchlist: [{ symbol: 'EEE', targetBuyPrice: 95, notes: 'after results' }] },
      currentStep: 9, phase: 'questionnaire', savedAt: '2026-12-24T00:00:00Z',
    });
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByText('Open command centre'));
    await waitFor(() => expect(loadOnboardingSummary()?.onboarded).toBe(true));
    expect(loadLocalWatchlist()).toEqual([expect.objectContaining({ symbol: 'EEE', targetBuyPrice: 95, targetSignalScore: 70, notes: 'after results' })]);
    // A visitor has no account: nothing was sent to one.
    expect(names).toEqual([]);
  });
});
