// @vitest-environment jsdom
/**
 * Someone looking around the main site with no account goes through setup. What it says there has to be true there:
 * the goal step ticks once it is saved, risk is asked of someone new, the count is steady and ends once, and the
 * last screen speaks of an account, not of Solo (Lyra-walk, 25 Dec 2026, on 0.957.1).
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

/** Setup from its first screen to its last; what each screen says under its bar. */
async function walk(first: RegExp) {
  window.history.replaceState(null, '', '/onboarding');
  render(<OnboardingPage />);
  const says = () => screen.getByRole('progressbar', { name: 'Question' }).getAttribute('aria-valuetext');
  await screen.findByRole('radio', { name: first });
  const seen = [says()];
  fireEvent.click(screen.getByRole('radio', { name: first }));
  for (let left = 12; left > 0; left -= 1) {
    seen.push(says());
    const skip = screen.queryByRole('button', { name: 'Skip' });
    if (!skip) break;
    fireEvent.click(skip);
  }
  return seen;
}

describe('setup from start to end, with no account', () => {
  it.each([
    ['someone new to this', /New to this/, 7],
    ['someone who has traded', /Intermediate/, 8],
  ])('%s sees one count that never changes its total and ends once', async (_, first, questions) => {
    const seen = await walk(first);
    const counted = Array.from({ length: questions - 1 }, (_, i) => `Question ${i + 2} of ${questions}`);
    // The first answer settles how many follow, so the first screen gives its number and no total.
    expect(seen).toEqual(['Question 1', ...counted, 'Last step']);
  });

  it('the last screen says what is true there: no Solo, and a way to an account on this site', async () => {
    await walk(/New to this/);
    const last = screen.getByRole('main');
    expect(within(last).getByRole('heading', { level: 1 }).textContent).toBe('Alerts need an account');
    expect(last.textContent).not.toContain('Solo');
    expect(within(last).queryByText('It runs on this device only.')).toBeNull();
    expect(within(last).getByRole('link', { name: 'Create a free account' }).getAttribute('href')).toBe('/auth/signup');
    expect(within(last).queryByRole('link', { name: 'Open Lyra with accounts' })).toBeNull();
    expect(within(last).getByRole('button', { name: 'Finish' })).toBeTruthy();
  });
});
