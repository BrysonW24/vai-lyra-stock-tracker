// @vitest-environment jsdom
/**
 * look-around-v3.html, frame 8: a new account opened after a look around. Setup says what it already has from
 * this device, asks only the rest, and skipping it never drops what was brought.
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

beforeEach(() => {
  installMemoryStorage();
  holdings = null;
  names = [];
  updateUser.mockClear();
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url === '/api/portfolio' && init?.method === 'PUT') holdings = body.holdings;
    if (url === '/api/watchlist' && init?.method === 'POST') names.push(body);
    if (url === '/api/portfolio' && !init?.method) return { ok: true, status: 200, json: async () => ({ ok: true, held: [] }) };
    return { ok: true, status: 200, json: async () => ({ ok: true, profile: null, baseCurrency: null, skipped: [], added: [], alreadyHeld: [] }) };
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
/** What the question bar counts to, once the questions have opened. */
const barCountsTo = () => Number(screen.getByRole('progressbar', { name: 'Question' }).getAttribute('aria-valuetext')?.split(' of ')[1]);
/** The number on the brought screen's main button. */
const promised = () => Number(screen.getByRole('button', { name: /^Answer / }).textContent?.match(/\d+/)?.[0]);
const rows = (card: string) => [...screen.getByRole('region', { name: card }).querySelectorAll('li')].map((row) => row.textContent?.replace(/\u00a0/g, ' '));

describe('a new account with holdings and names kept on this device', () => {
  beforeEach(() => {
    saveLocalHoldings(FOUR);
    saveLocalWatchlist([{ symbol: 'EEE' }, { symbol: 'FFF' }]);
  });

  it('says what it has, how many questions each part asks now, and what waits for later', async () => {
    render(<OnboardingPage />);
    expect(await screen.findByRole('heading', { name: 'Set up Lyra' })).toBeTruthy();
    expect(page()).toContain('5 short questions now');
    expect(screen.getByRole('progressbar', { name: 'Setup' }).getAttribute('aria-valuetext')).toBe('Step 3 of 7');
    expect(rows('From your look around')).toEqual([
      expect.stringMatching(/^Your holdings.*4, brought from this device.*Have it$/),
      expect.stringMatching(/^Names you watch.*2, brought from this device.*Have it$/),
      expect.stringMatching(/^Your markets.*ASX, from what you hold.*Have it$/),
    ]);
    expect(rows('Still to ask')).toEqual(
      [/^1\s*About you\s*4 questions$/, /^2\s*Your alerts\s*1 question$/, /^Your strategy\s*Later, on Home$/, /^Your money\s*Later, on Home$/].map((row) => expect.stringMatching(row)),
    );
  });

  it('"Skip for now" still saves what was brought, and only the rest waits on Home', async () => {
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip for now' }));
    await waitFor(() => expect(updateUser).toHaveBeenCalled());
    expect(holdings?.map((sent) => [sent.symbol, sent.quantity])).toEqual([['AAA.AX', 10], ['BBB.AX', 20], ['CCC.AX', 30], ['DDD.AX', 40]]);
    expect(names.map((sent) => sent.symbol)).toEqual(['EEE', 'FFF']);
    const waiting = loadOnboardingSummary()?.skipped ?? [];
    expect(waiting).toEqual(expect.arrayContaining(['profile', 'strategy', 'capital', 'alerts']));
    for (const had of ['holdings', 'watchlist', 'markets']) expect(waiting).not.toContain(had);
  });

  it('the button gives the number the questions then count to', async () => {
    render(<OnboardingPage />);
    const button = await screen.findByRole('button', { name: 'Answer 5 questions' });
    const said = promised();
    fireEvent.click(button);
    expect(await screen.findByRole('heading', { name: /How experienced are you\?/ })).toBeTruthy();
    // Eight on an account, less company sizes, names and holdings.
    expect(screen.getByRole('progressbar', { name: 'Question' }).getAttribute('aria-valuetext')).toBe('Question 1 of 5');
    expect(barCountsTo()).toBe(said);
  });
});

describe('a new account that brought less, or nothing', () => {
  it('names only: holdings and markets are still to ask', async () => {
    saveLocalWatchlist([{ symbol: 'EEE' }]);
    render(<OnboardingPage />);
    expect(await screen.findByRole('heading', { name: 'Set up Lyra' })).toBeTruthy();
    // Someone new to this is not asked what they own, so the number is a most until the first answer.
    expect(page()).toContain('Up to 7 short questions now');
    expect(screen.getByRole('button', { name: 'Answer up to 7 questions' })).toBeTruthy();
    expect(rows('From your look around')).toEqual([expect.stringMatching(/^Names you watch.*1, brought from this device.*Have it$/)]);
    expect(rows('Still to ask')).toEqual(
      [/^1\s*About you\s*4 questions$/, /^2\s*Your markets\s*1 question$/, /^3\s*Your holdings\s*1 question, unless you are new to this$/,
        /^4\s*Your alerts\s*1 question$/, /^Your strategy\s*Later, on Home$/, /^Your money\s*Later, on Home$/].map((row) => expect.stringMatching(row)),
    );
  });

  it('a holding on a US exchange beside the ASX ones names both markets', async () => {
    saveLocalHoldings([...FOUR, { symbol: 'GGG', quantity: 3, averageBuyPrice: 50, purchaseDate: '2025-02-03' }]);
    render(<OnboardingPage />);
    expect(await screen.findByRole('heading', { name: 'Set up Lyra' })).toBeTruthy();
    expect(page()).toContain('ASX and US, from what you hold');
    expect(page()).toContain('6 short questions now');
  });

  it('nothing on this device: the first question, as before', async () => {
    render(<OnboardingPage />);
    expect(await screen.findByRole('heading', { name: /How experienced are you\?/ })).toBeTruthy();
    expect(screen.queryByText('From your look around')).toBeNull();
    expect(screen.getByRole('progressbar', { name: 'Question' }).getAttribute('aria-valuetext')).toBe('Question 1');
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
