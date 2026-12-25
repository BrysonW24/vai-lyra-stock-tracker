// @vitest-environment jsdom
// Each first-run screen asks one question. Older checkpoints retain their saved answers.

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialOnboardingState } from '@/lib/onboarding';
import { loadOnboardingProgress, saveOnboardingProgress } from '@/lib/onboarding-progress';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';
import { buildConstraintsBlock, missingAnswers } from '@/lib/ai/user-context';
import type { SetupStatus } from '@/lib/setup-status';

let configured = true;
const replace = vi.fn();
const push = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({ auth: { updateUser: async () => ({ error: null }) } }),
}));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

import OnboardingPage from '@/app/onboarding/page';
import { SimpleSetup } from '@/components/simple/SimpleSetup';
import { ChangeSetupMenu } from '@/components/onboarding/ChangeSetupMenu';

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
  push.mockClear();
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
const counter = () => screen.getByText(/^Step \d+(?: of \d+)?$/).textContent;

/** Presses "Skip for now" until the page goes home; returns the counter shown on each screen. */
async function skipEverything(): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 12 && replace.mock.calls.length === 0; i += 1) {
    const skip = screen.queryByRole('button', { name: 'Skip' }) ?? await screen.findByRole('button', { name: 'Finish' });
    seen.push(screen.getByRole('progressbar').getAttribute('aria-valuetext') ?? '');
    fireEvent.click(skip);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  return seen;
}

describe('the first run is the questions (rows 514, 523, 451)', () => {
  it('opens on the first question: no reveal, no feature tour, no path picker', async () => {
    render(<OnboardingPage />);
    expect(await screen.findByRole('button', { name: 'Skip' })).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('Question 1');
    expect(screen.getByRole('heading', { name: /How experienced are you/ })).toBe(document.activeElement);
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/Set up Lyra|Build your command centre|Quick start|Paper Bot|Models that earn/);
  });

  it('"Skip setup" leaves at once from the first question, with every question left for later', async () => {
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip setup' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  });

  it('on Solo, "Skip setup" is one tap deeper: Back leads to the welcome page and its "Look around first"', async () => {
    configured = false;
    render(<OnboardingPage />);
    await screen.findByRole('radio', { name: /New to this/ });
    expect(screen.queryByRole('button', { name: 'Skip setup' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(push).toHaveBeenCalledWith('/welcome');
  });

  it('is nine short questions and the optional goal, each with Skip, and skipping the last lands home', async () => {
    render(<OnboardingPage />);
    const seen = await skipEverything();
    // The goal is asked of an account before alerts. It is optional, so it is not one of the nine.
    expect(seen).toEqual(['Question 1', ...Array.from({ length: 7 }, (_, i) => `Question ${i + 2} of 9`), 'Optional', 'Question 9 of 9']);
    expect(replace).toHaveBeenCalledWith('/');
  });

  it('a skipped question writes nothing: no defaults, no example names, no money or alert choices', async () => {
    render(<OnboardingPage />);
    await skipEverything();
    expect(sent('/api/watchlist')).toHaveLength(0);
    expect(sent('/api/portfolio')).toHaveLength(0);
    for (const call of sent('/api/onboarding')) {
      expect(call.body.profile).toBeUndefined();
      expect(call.body.capital).toBeUndefined();
      expect(call.body.alerts).toBeUndefined();
      expect(call.body.strategy).toBeUndefined();
    }
    expect(loadOnboardingSummary()?.skipped?.sort()).toEqual(['alerts', 'capital', 'holdings', 'markets', 'profile', 'strategy', 'watchlist']);
  });

  it('remembers the selected answer on Back, resumes the same question and saves only confirmed fields', async () => {
    const mount = render(<OnboardingPage />);
    const intermediate = await screen.findByRole('radio', { name: 'Intermediate' });
    fireEvent.keyDown(intermediate, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Advanced' }));
    fireEvent.click(intermediate);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('radio', { name: 'Intermediate' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Advanced' }));
    mount.unmount();
    render(<OnboardingPage />);
    expect(await screen.findByRole('heading', { name: /What is your style/ })).toBeTruthy();
    expect(sent('/api/onboarding')).toHaveLength(0);
    await skipEverything();
    expect(sent('/api/onboarding')[0]?.body.profile).toEqual({ tradedBefore: 'yes', experienceLevel: 'advanced' });
    expect(sent('/api/onboarding')[0]?.body.strategy).toBeUndefined();
    expect(loadOnboardingSummary()?.skipped).toContain('strategy');
  });

  it('skips the holdings question for a new reader and keeps deferred money for Home', async () => {
    configured = false;
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByRole('radio', { name: /New to this/ }));
    const rest = await skipEverything();
    expect(rest).toEqual([...[2, 3, 4, 5, 6, 7].map((at) => `Question ${at} of 7`), 'Last step']);
    expect(loadOnboardingSummary()?.tradedBefore).toBe('no');
    expect(loadOnboardingSummary()?.skipped).toContain('capital');
    expect(sent('/api/portfolio')).toHaveLength(0);
  });

  it('a checkpoint saved on the old tour or welcome opens on the first question', async () => {
    saveOnboardingProgress({ state: createInitialOnboardingState('full_setup'), currentStep: 1, phase: 'primer', savedAt: '2026-12-10T00:00:00Z' });
    render(<OnboardingPage />);
    await screen.findByRole('button', { name: 'Skip for now' });
    expect(counter()).toBe('Step 1');
  });
});

describe('Solo skips the unavailable Alerts question (V5B-017)', () => {
  it('counts eight questions then explains device limits without writing alert choices', async () => {
    configured = false;
    const existingAlerts = JSON.stringify({ mode: 'quiet', modeChosen: true });
    window.localStorage.setItem('lyra.alertPrefs', existingAlerts);
    render(<OnboardingPage />);
    const seen = await skipEverything();
    expect(seen).toEqual(['Question 1', ...Array.from({ length: 7 }, (_, i) => `Question ${i + 2} of 8`), 'Last step']);
    expect(screen.queryByText('Review your notification options.')).toBeNull();
    expect(loadOnboardingSummary()?.skipped).toEqual(['profile', 'markets', 'watchlist', 'holdings', 'strategy', 'capital']);
    expect(sent('/api/onboarding').every((call) => call.body.alerts === undefined)).toBe(true);
    expect(window.localStorage.getItem('lyra.alertPrefs')).toBe(existingAlerts);
  });

  it('resumes an old Alerts cursor on Capital with the saved answers intact', async () => {
    configured = false;
    const state = createInitialOnboardingState('full_setup');
    state.profile = { ...state.profile, tradedBefore: 'yes' };
    state.alerts = { ...state.alerts!, dailyDigest: true };
    saveOnboardingProgress({ state, currentStep: 8, phase: 'questionnaire', savedAt: '2026-12-10T00:00:00Z' });
    render(<OnboardingPage />);
    await waitFor(() => expect(counter()).toBe('Step 6 of 6'));
    expect(screen.getByRole('heading', { name: 'Your money (optional)' })).toBeTruthy();
    expect(loadOnboardingProgress()?.state.profile?.tradedBefore).toBe('yes');
    expect(loadOnboardingProgress()?.state.alerts?.dailyDigest).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(counter()).toBe('Step 5 of 6'));
  });

  it('sends an old Solo Alerts deep link to notification information', async () => {
    configured = false;
    window.history.replaceState(null, '', '/onboarding?beat=alerts&only=1');
    render(<OnboardingPage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/account/notifications'));
    expect(screen.queryByRole('heading', { name: 'Review your notification options.' })).toBeNull();
  });
});

describe('a skipped question stays reachable', () => {
  const status: SetupStatus = { signedIn: true, profileComplete: true, hasPortfolio: true, hasWatchlist: true, hasNotifications: true };

  it('home lists it under Finish setting up, with a count and what answering it unlocks', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 1, watchlistCount: 1, skipped: ['capital', 'strategy'] });
    const { container } = render(<SimpleSetup status={status} />);
    const summary = await waitFor(() => {
      const node = container.querySelector('summary');
      expect(node?.textContent).toContain('Finish setting up');
      return node!;
    });
    expect(summary.textContent).toContain('5 of 7 done');
    const money = screen.getByRole('link', { name: /Your money/ });
    expect(money.getAttribute('href')).toBe('/onboarding?beat=capital&only=1');
    expect(money.textContent).toContain('checks an idea against your cash');
    expect(screen.getByRole('link', { name: /How you pick a name/ }).getAttribute('href')).toBe('/onboarding?beat=strategy&only=1');
    expect(screen.getByRole('link', { name: 'Change my setup' }).getAttribute('href')).toBe('/onboarding?replay=1');
  });

  it('Change my setup offers every question, markets and strategy included', () => {
    render(<ChangeSetupMenu soloMode={false} />);
    const hrefs = within(screen.getByRole('list')).getAllByRole('link').map((row) => row.getAttribute('href'));
    for (const beat of ['holdings', 'watchlist', 'markets', 'profile', 'strategy', 'capital', 'alerts']) {
      expect(hrefs).toContain(`/onboarding?beat=${beat}&only=1`);
    }
  });

  it('answering it later saves that answer and takes it off the list', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, skipped: ['strategy', 'capital'] });
    window.history.replaceState(null, '', '/onboarding?beat=strategy&only=1');
    render(<OnboardingPage />);
    for (const name of ['Weekly', 'Ride momentum', 'Some', 'Use this']) {
      fireEvent.click(await screen.findByRole('button', { name }));
    }
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect((sent('/api/onboarding')[0]?.body.strategy as { strategyId?: string }).strategyId).toBeTruthy();
    expect(loadOnboardingSummary()?.skipped).toEqual(['capital']);
  });
});

describe('the AI uses the answers given and asks for a missing one', () => {
  it('a saved profile reaches the prompt: cash, risk and the chosen strategy', () => {
    const block = buildConstraintsBlock({ fromProfile: true, cashAvailable: 5000, baseCurrency: 'AUD', riskComfort: 'balanced', experienceLevel: 'intermediate', primaryGoal: 'long_term_growth', strategyId: 'momentum-recovery' });
    expect(block).toContain('Cash available to deploy');
    expect(block).toContain('Risk comfort: balanced');
    expect(block).toContain('How they pick names: Oversold Recovery');
    expect(block).not.toContain('NOT GIVEN YET');
  });

  it('a skipped answer is named, with the rule to ask only when a reply needs it', () => {
    const block = buildConstraintsBlock({ fromProfile: true, riskComfort: 'balanced', experienceLevel: 'beginner', primaryGoal: 'learn' });
    expect(block).toContain('SETUP ANSWERS NOT GIVEN YET');
    expect(block).toContain('Money to invest (cash available)');
    expect(block).toContain('How they pick names (strategy)');
    expect(block).toMatch(/ask for that one answer in one short question/);
    expect(block).toMatch(/never guess them/);
    expect(missingAnswers({ cashAvailable: 100, riskComfort: 'x', experienceLevel: 'y', primaryGoal: 'z', strategyId: 'momentum-recovery' })).toEqual([]);
  });

  it('a hand-built constraints object is not read as a reader who skipped everything', () => {
    expect(buildConstraintsBlock({})).toBe('');
  });
});
