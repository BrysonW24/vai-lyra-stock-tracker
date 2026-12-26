// @vitest-environment jsdom
// Setup is what you own, the goal and your line (join-in-five-v3.html). What it no longer asks waits on Home, and an
// older checkpoint keeps its saved answers.

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialOnboardingState, type OnboardingState } from '@/lib/onboarding';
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

const bar = () => screen.getByRole('progressbar', { name: 'Setup' }).getAttribute('aria-valuetext');
const title = () => screen.getByRole('heading', { level: 1 }).textContent;

/** Presses Skip until there is none, then Open Home; returns the bar on each screen. */
async function skipEverything(): Promise<string[]> {
  await screen.findByRole('button', { name: 'Skip' });
  const seen = [bar()!];
  for (let skip = screen.queryByRole('button', { name: 'Skip' }); skip; skip = screen.queryByRole('button', { name: 'Skip' })) {
    fireEvent.click(skip);
    seen.push(bar()!);
  }
  fireEvent.click(screen.getByRole('button', { name: 'Open Home' }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  return seen;
}
/** A setup left when it still asked nine questions, at this one. */
const leftAt = (firstQuestion: number, answers: Partial<OnboardingState>) =>
  saveOnboardingProgress({ state: { ...createInitialOnboardingState('full_setup'), ...answers, firstQuestion }, currentStep: 2, phase: 'questionnaire', savedAt: '2026-12-20T00:00:00Z' });

describe('the first run is what you own, your goal and your line', () => {
  it('opens on what you own: no reveal, no feature tour, no questions about the reader', async () => {
    render(<OnboardingPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'What do you own?' })).toBeTruthy();
    expect(bar()).toBe('3 of 5');
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/Set up Lyra|Build your command centre|Quick start|Paper Bot|Models that earn|How experienced|How long do you hold/);
  });

  it('is three screens on an account, each with Skip but the last, and ends on Home', async () => {
    render(<OnboardingPage />);
    expect(await skipEverything()).toEqual(['3 of 5', '4 of 5', '5 of 5']);
  });

  it('what is skipped, or no longer asked, writes nothing and waits on Home', async () => {
    render(<OnboardingPage />);
    await skipEverything();
    for (const url of ['/api/watchlist', '/api/portfolio', '/api/onboarding', '/api/preferences']) expect(sent(url), url).toHaveLength(0);
    expect(loadOnboardingSummary()?.skipped?.sort()).toEqual(['alerts', 'capital', 'holdings', 'markets', 'profile', 'strategy', 'watchlist']);
  });

  it('Back from the goal, and a reload, both keep the place', async () => {
    const mount = render(<OnboardingPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^I own nothing yet/ }));
    expect(title()).toBe('Your goal');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(title()).toBe('What do you own?');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    mount.unmount();
    render(<OnboardingPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Your goal' })).toBeTruthy();
  });

  it('a setup left at a question no longer asked keeps every answer, and Home does not ask for them again', async () => {
    leftAt(4, { profile: { tradedBefore: 'yes', experienceLevel: 'advanced', investingStyle: 'momentum_trader' }, completedSteps: [2] });
    render(<OnboardingPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'What do you own?' })).toBeTruthy();
    await skipEverything();
    expect(sent('/api/onboarding')[0]?.body.profile).toMatchObject({ tradedBefore: 'yes', experienceLevel: 'advanced', investingStyle: 'momentum_trader' });
    expect(sent('/api/onboarding')[0]?.body.alerts).toBeUndefined();
    expect(sent('/api/onboarding')[0]?.body.strategy).toBeUndefined();
    const waiting = loadOnboardingSummary()?.skipped;
    expect(waiting).not.toContain('profile');
    expect(waiting).toEqual(expect.arrayContaining(['markets', 'watchlist', 'holdings', 'alerts', 'strategy', 'capital']));
  });

  it('a checkpoint saved on the old tour or welcome opens on the first question', async () => {
    saveOnboardingProgress({ state: createInitialOnboardingState('full_setup'), currentStep: 1, phase: 'primer', savedAt: '2026-12-10T00:00:00Z' });
    render(<OnboardingPage />);
    await screen.findByRole('button', { name: 'Skip for now' });
    expect(counter()).toBe('Step 1');
  });
});

describe('Solo has no account to keep a goal or send alerts (V5B-017)', () => {
  it('counts two screens, says alerts need an account, and leaves saved alert choices alone', async () => {
    configured = false;
    const existingAlerts = JSON.stringify({ mode: 'quiet', modeChosen: true });
    window.localStorage.setItem('lyra.alertPrefs', existingAlerts);
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(bar()).toBe('2 of 2');
    expect(document.body.textContent).toContain('Alerts need an account.');
    fireEvent.click(screen.getByRole('button', { name: 'Open Home' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(loadOnboardingSummary()?.skipped?.sort()).toEqual(['capital', 'holdings', 'markets', 'profile', 'strategy', 'watchlist']);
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
    for (const name of [/^A few months/, 'Some', 'Use this']) {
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
