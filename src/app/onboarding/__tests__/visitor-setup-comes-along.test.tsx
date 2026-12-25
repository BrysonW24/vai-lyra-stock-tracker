// @vitest-environment jsdom
/**
 * A setup begun in Look around and not finished comes along to the first account made in this browser. It opens on what
 * it has, and nothing reaches the account before the reader says so. Anywhere else setup starts fresh.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadProfile } from '@/lib/account';
import { forgetOwner } from '@/lib/device-owner';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import { createInitialOnboardingState, type OnboardingState } from '@/lib/onboarding';
import { loadOnboardingProgress, saveOnboardingProgress } from '@/lib/onboarding-progress';
import { OWN_AT } from '@/lib/onboarding-beat';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const updateUser = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({
    auth: { updateUser, getSession: async () => ({ data: { session: /sb-x-auth-token=./.test(document.cookie) ? { user: { user_metadata: {} } } : null } }) },
  }),
}));

import OnboardingPage from '@/app/onboarding/page';
import { SimpleSetup } from '@/components/simple/SimpleSetup';

/** What the account says it holds. */
let held: () => Response | Promise<Response>;
/** Everything saved since the page was opened. */
let sent: string[];
let profileSent: Record<string, unknown> | undefined;
const none = () => Response.json({ ok: true, profile: null, baseCurrency: null });

/** The page opened by this account, or in Look around. */
const be = (id: string | null) => {
  cleanup();
  document.cookie = id
    ? `sb-x-auth-token=base64-${Buffer.from(JSON.stringify({ user: { id, email: `${id}@example.test` } })).toString('base64url')}; path=/`
    : 'sb-x-auth-token=; path=/; max-age=0';
  document.cookie = id ? 'lyra_demo=; path=/; max-age=0' : 'lyra_demo=1; path=/';
  forgetOwner();
  sent = [];
};
const open = (id: string | null) => {
  be(id);
  render(<OnboardingPage />);
};
const question = (name: RegExp) => screen.findByRole('heading', { level: 1, name });
const FIRST = /What do you own\?/;
const FOUND = /1 holding found/;
const LAST = /Your first holding is in|Your line is ready/;
const page = () => document.body.textContent?.replace(/\u00a0/g, ' ') ?? '';
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
// Made up: the company is real, the holding is nobody's.
const NVDA = { symbol: 'NVDA', quantity: 10, averageBuyPrice: 120, purchaseDate: '2025-02-03' };
/** A holding kept in Look around, setup opened on it and said to be theirs, then the reader leaves. */
const begin = async () => {
  be(null);
  saveLocalHoldings([NVDA]);
  render(<OnboardingPage />);
  await question(FOUND);
  press('This is mine');
  await question(LAST);
};
/** A setup left in Look around while it still asked about the reader. */
const left = async (answers: Partial<OnboardingState>) => {
  open(null);
  await question(FIRST);
  cleanup();
  saveOnboardingProgress({ state: { ...createInitialOnboardingState('full_setup'), firstQuestion: 4, ...answers }, currentStep: 2, phase: 'questionnaire', savedAt: '2026-12-20T00:00:00Z' });
};
const ADVANCED = { tradedBefore: 'yes', experienceLevel: 'advanced', investingStyle: 'momentum_trader' } as const;
/** Setup as a new account's first visit has it: nothing of the one left here. */
const fresh = async () => {
  open('new');
  await question(FIRST);
  await waitFor(() => expect(loadOnboardingProgress()?.state.firstQuestion).toBe(OWN_AT));
  expect(loadOnboardingProgress()?.state.profile?.investingStyle).toBeUndefined();
};
const finish = async () => {
  open('new');
  await question(FIRST);
  for (const name of ['Skip', 'Skip', 'Open Home']) press(name);
  await waitFor(() => expect(updateUser).toHaveBeenCalled());
};

beforeEach(() => {
  installMemoryStorage();
  held = none;
  sent = [];
  profileSent = undefined;
  updateUser.mockClear();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    // Reading prices is not saving.
    if (init?.method && init.method !== 'GET' && !/closes|actions|ticker-lookup|activation/.test(url)) sent.push(`${init.method} ${url}`);
    if (url === '/api/onboarding' && init?.body) profileSent = JSON.parse(String(init.body)).profile;
    if (url === '/api/onboarding' && !init?.body) return held();
    return Response.json({ ok: true, held: [], skipped: [], added: [], alreadyHeld: [] });
  });
  window.history.replaceState(null, '', '/onboarding');
});
afterEach(() => {
  cleanup();
  for (const name of ['sb-x-auth-token', 'lyra_demo', 'lyra_onboarded', 'lyra_signed_out']) document.cookie = `${name}=; path=/; max-age=0`;
  forgetOwner();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('shows the holding it has, saves nothing, and carries on where it was left', async () => {
  await begin();
  open('new');
  await question(FOUND);
  expect(page()).toContain('From your look around');
  expect(screen.getByRole('progressbar', { name: 'Setup' }).getAttribute('aria-valuetext')).toBe('3 of 5');
  expect([sent, updateUser.mock.calls, loadOnboardingSummary(), loadProfile().displayName]).toEqual([[], [], null, '']);
  press('This is mine');
  await question(/Your goal/);
  expect(sent).toContain('PUT /api/portfolio');
  // From here it is the account's own, and a reload opens the goal.
  await waitFor(() => expect(loadOnboardingProgress()?.state.portfolio).toMatchObject([{ symbol: 'NVDA', quantity: 10 }]));
  open('new');
  await question(/Your goal/);
  expect(sent).toEqual([]);
});

it.each<[string, Partial<OnboardingState['profile']>]>([
  ['all of it was answered', { experienceLevel: 'advanced', investingStyle: 'momentum_trader', primaryGoal: 'manage_risk', preferredTimeframe: 'monthly', riskComfort: 'balanced' }],
  ['only some of it was', { experienceLevel: 'advanced', investingStyle: 'momentum_trader' }],
])('keeps what was said about the reader when %s, and does not ask again', async (_, answers) => {
  await left({ profile: { tradedBefore: 'yes', ...answers } });
  await finish();
  expect(profileSent).toMatchObject({ ...answers });
  expect(loadOnboardingSummary()?.profile).toMatchObject({ ...answers });
  expect(loadOnboardingSummary()?.skipped).not.toContain('profile');
});

it('starts fresh on an account that already has a setup', async () => {
  await left({ profile: ADVANCED });
  held = () => Response.json({ ok: true, profile: { experienceLevel: 'beginner' } });
  await fresh();
});

it.each<[string, () => Response | Promise<Response>]>([
  ['answers with a fault', () => Response.json({ ok: false }, { status: 500 })],
  ['cannot be reached', () => Promise.reject(new TypeError('Failed to fetch'))],
])('starts fresh when the account %s', async (_, says) => {
  await left({ profile: ADVANCED });
  held = says;
  await fresh();
});

it('starts fresh when another account was used in this browser first', async () => {
  open('other');
  await question(FIRST);
  await left({ profile: ADVANCED });
  await fresh();
});

it('is nothing to bring when no question was answered', async () => {
  open(null);
  await question(FIRST);
  open('new');
  await question(FIRST);
});

it('is still the visitor’s own when they come back to Look around', async () => {
  await begin();
  open(null);
  await question(LAST);
});

it('Home’s "Set up Lyra" opens it where the visitor left off', async () => {
  await begin();
  cleanup();
  render(<SimpleSetup visitor status={{ signedIn: false, hasPortfolio: false, hasWatchlist: false, profileComplete: false, hasNotifications: false }} />);
  const link = await screen.findByText('Set up Lyra');
  expect(link.getAttribute('href')).toBe('/onboarding');
  window.history.replaceState(null, '', link.getAttribute('href'));
  open(null);
  await question(LAST);
});
