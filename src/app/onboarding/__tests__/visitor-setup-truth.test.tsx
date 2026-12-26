// @vitest-environment jsdom
/**
 * Someone looking around the main site with no account goes through setup. What it says there has to be true there:
 * the goal step ticks once it is saved, risk is asked of someone new, the count is steady and ends once, and the
 * last screen speaks of an account, not of Solo (Lyra-walk, 25 Dec 2026, on 0.957.1).
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import type { SetupStatus } from '@/lib/setup-status';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace, refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { updateUser: async () => ({ error: null }), getSession: async () => ({ data: { session: null } }) } }),
}));

import OnboardingPage from '@/app/onboarding/page';
import { OperatorProfileForm } from '@/components/onboarding/OperatorProfileForm';
import { SimpleSetup } from '@/components/simple/SimpleSetup';
import type { OperatorProfile } from '@/lib/onboarding';

/** What the server says of someone with no session. */
const NOBODY: SetupStatus = { signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false };

beforeEach(() => {
  installMemoryStorage();
  replace.mockClear();
  document.cookie = 'lyra_demo=1; path=/';
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async () => Response.json({ ok: false, error: 'Sign in' }, { status: 401 }));
});
afterEach(() => {
  cleanup();
  for (const name of ['lyra_demo', 'lyra_onboarded']) document.cookie = `${name}=; path=/; max-age=0`;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const NEW_ANSWERS = ['Build long-term wealth', 'Starting from scratch', 'Check in now and then', 'Explain things in plain English', 'Not sure yet'];
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

/** Home's "Set your experience and risk", answered by someone who has never traded. */
async function answerAsNew() {
  window.history.replaceState(null, '', '/onboarding?beat=profile&only=1');
  render(<OnboardingPage />);
  fireEvent.click(await screen.findByRole('button', { name: "No, I'm new to this" }));
  NEW_ANSWERS.forEach(press);
}

describe('"Set your experience and risk", with no account', () => {
  it('asks someone new about risk before it can be saved', async () => {
    await answerAsNew();
    expect(screen.getByRole('button', { name: 'Answer 1 more to continue' })).toHaveProperty('disabled', true);
    press('Conservative');
    expect(screen.getByText(/^Conservative: Lyra flags a holding for review at a 5% fall/)).toBeTruthy();
    press('Save answers');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(loadOnboardingSummary()).toMatchObject({ tradedBefore: 'no', riskComfort: 'conservative' });
  });

  it('asks someone who answered before it was a question, and still lets them save without it', () => {
    const before: OperatorProfile = {
      tradedBefore: 'no', beginnerMotivation: 'grow_savings', beginnerKnowledge: 'scratch', beginnerInvolvement: 'guide_me',
      beginnerLearningStyle: 'plain_english', beginnerHorizon: 'few_months',
    };
    const saved = vi.fn();
    render(<OperatorProfileForm profile={before} onChange={() => {}} onNext={saved} nextLabel="Save answers" revisiting />);
    expect(screen.getByRole('button', { name: 'Conservative' }).getAttribute('aria-pressed')).toBe('false');
    press('Save answers');
    expect(saved).toHaveBeenCalledOnce();
  });

  it('counts as done on Home once saved, and again after a reload', async () => {
    await answerAsNew();
    if (screen.queryByRole('button', { name: 'Conservative' })) press('Conservative');
    press('Save answers');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    for (const visit of ['the way back', 'a reload']) {
      cleanup();
      render(<SimpleSetup status={NOBODY} visitor />);
      expect(await screen.findByText('1 of 3 done'), visit).toBeTruthy();
      expect(screen.queryByRole('link', { name: /Set your experience and risk/ }), visit).toBeNull();
    }
  });

  it('is not counted before it is answered', async () => {
    render(<SimpleSetup status={NOBODY} visitor />);
    expect(await screen.findByText('0 of 3 done')).toBeTruthy();
  });

  it('is never read from this device for someone signed in: the account says', async () => {
    await answerAsNew();
    if (screen.queryByRole('button', { name: 'Conservative' })) press('Conservative');
    press('Save answers');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    cleanup();
    render(<SimpleSetup status={{ ...NOBODY, signedIn: true }} />);
    expect(await screen.findByRole('link', { name: /Set your experience and risk/ })).toBeTruthy();
  });
});

describe('setup from start to end, with no account', () => {
  it('is two screens, says it is kept on this device, and never speaks of Solo', async () => {
    window.history.replaceState(null, '', '/onboarding');
    render(<OnboardingPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'What do you own?' })).toBeTruthy();
    const bar = () => screen.getByRole('progressbar', { name: 'Setup' }).getAttribute('aria-valuetext');
    const says = () => screen.getByRole('main').textContent ?? '';
    expect(bar()).toBe('1 of 2');
    expect(says()).toContain('Saved on this device');
    expect(says()).not.toContain('Solo');
    press('Skip');
    expect(bar()).toBe('2 of 2');
    expect(says()).toContain('Alerts need an account.');
    expect(says()).not.toContain('Solo');
    press('Open Home');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(loadOnboardingSummary()).toMatchObject({ onboarded: true, portfolioCount: 0 });
  });
});
