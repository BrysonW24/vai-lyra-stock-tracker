// @vitest-environment jsdom
/**
 * Setup questions on a phone (board row 424; audit V4-017 to V4-020). Renders the real page, shell
 * and form and reads the rendered nodes.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OnboardingShell } from '@/components/onboarding/OnboardingShell';
import { OperatorProfileForm } from '@/components/onboarding/OperatorProfileForm';
import type { OperatorProfile } from '@/lib/onboarding';
import { thresholdsForRisk } from '@/lib/portfolio-actions';

let configured = false;
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({ auth: { updateUser: async () => ({ error: null }) } }),
}));

import OnboardingPage from '@/app/onboarding/page';

let fetched: string[];

beforeEach(() => {
  configured = false;
  fetched = [];
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) },
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url);
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = 'lyra_demo=; path=/; max-age=0';
  window.history.replaceState(null, '', '/');
});

async function openQuestion(beat: string) {
  window.history.replaceState(null, '', `/onboarding?beat=${beat}`);
  render(<OnboardingPage />);
  await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeTruthy());
}

describe('one question opened on its own', () => {
  it('shows no progress bar, no dots and no counter, and nothing is picked for the reader', async () => {
    await openQuestion('profile');
    expect(screen.queryByTestId('setup-dots')).toBeNull();
    expect(screen.queryByTestId('setup-progress')).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d+\s*\/\s*\d+/);
    expect(document.querySelectorAll('[aria-pressed="true"]').length).toBe(0);
  });

  it('names where the arrow at the top goes', async () => {
    await openQuestion('profile');
    const arrow = screen.getByLabelText('Back to Lyra');
    expect(arrow.className).toMatch(/(^| )h-11 w-11( |$)/);
    expect(screen.queryByLabelText('Go back')).toBeNull();
  });

  it('has a plain title and a plain line under it', async () => {
    await openQuestion('profile');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('A few questions about you');
    expect(screen.getByText('So Lyra can match its reads to your style.').className).toContain('text-sm');
  });
});

describe('the whole setup still shows where you are', () => {
  it('waits for the experience choice before showing the applicable total', () => {
    const { rerender } = render(
      <OnboardingShell currentStep={2} stepNumber={1} totalSteps={7} totalKnown={false} canGoBack onBack={() => {}}>
        <p>step</p>
      </OnboardingShell>,
    );
    const stepLabel = screen.getByText('Setup · 1');
    expect(stepLabel.className).not.toContain('hidden');
    expect(document.body.textContent).not.toContain('Setup · 1/7');
    expect(screen.queryByTestId('setup-dots')).toBeNull();
    rerender(
      <OnboardingShell currentStep={2} stepNumber={1} totalSteps={5} totalKnown={false} canGoBack onBack={() => {}}>
        <p>step</p>
      </OnboardingShell>,
    );
    expect(document.body.textContent).not.toContain('Setup · 1/5');
    rerender(
      <OnboardingShell currentStep={3} stepNumber={2} totalSteps={5} canGoBack onBack={() => {}}>
        <p>step</p>
      </OnboardingShell>,
    );
    expect(document.body.textContent).toContain('Setup · 2/5');
    expect(screen.getByTestId('setup-dots').children).toHaveLength(5);
  });

  it('keeps the bar, the dots and both back controls', () => {
    render(
      <OnboardingShell currentStep={2} stepNumber={2} totalSteps={9} canGoBack onBack={() => {}}>
        <p>step</p>
      </OnboardingShell>,
    );
    expect(screen.getByTestId('setup-progress')).toBeTruthy();
    expect(screen.getByTestId('setup-dots').children.length).toBe(9);
    expect(screen.getByLabelText('Go back')).toBeTruthy();
    expect(screen.getByText('Back')).toBeTruthy();
  });
});

describe('a chosen answer and the button that follows (V4-088, V4-089)', () => {
  const all: OperatorProfile = {
    tradedBefore: 'yes',
    experienceLevel: 'intermediate',
    investingStyle: 'long_term',
    primaryGoal: 'grow_portfolio',
    preferredTimeframe: 'weekly',
    riskComfort: 'balanced',
  };

  it('every chosen answer looks the same: solid, white text, a tick, no colour of its own', () => {
    render(<OperatorProfileForm profile={all} onChange={() => {}} onNext={() => {}} />);
    const chosen = [...document.querySelectorAll('[aria-pressed="true"]')] as HTMLElement[];
    expect(chosen.length).toBe(6);
    for (const answer of chosen) {
      expect(answer.className).toContain('bg-blue-deep');
      expect(answer.className).toContain('text-white');
      expect(answer.getAttribute('style')).toBeNull();
      expect(answer.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    }
    const open = document.querySelector('[aria-pressed="false"]') as HTMLElement;
    expect(open.querySelector('svg')).toBeNull();
  });

  it('ends on the solid Continue the other steps use', () => {
    render(<OperatorProfileForm profile={all} onChange={() => {}} onNext={() => {}} />);
    const next = screen.getByRole('button', { name: 'Continue' });
    expect(next.className).toContain('bg-[image:var(--lyra-cta-gradient)]');
    expect(next.className).toContain('text-white');
    expect(screen.queryByText(/Market universe/)).toBeNull();
  });
});

describe('the risk question says what it changes', () => {
  function Form() {
    const [profile, setProfile] = useState<OperatorProfile>({ tradedBefore: 'yes' });
    return <OperatorProfileForm profile={profile} onChange={setProfile} onNext={() => {}} />;
  }

  it('says what the answer is for before one is picked', () => {
    render(<Form />);
    expect(screen.getByText('This sets how far a holding can fall or rise before Lyra flags it for review.')).toBeTruthy();
  });

  it.each([
    ['Conservative', 'conservative', 'Conservative: Lyra flags a holding for review at a 6% fall or a 12% gain.'],
    ['Aggressive', 'aggressive', 'Aggressive: Lyra flags a holding for review at a 12% fall or a 25% gain.'],
    ['Experimental', 'experimental', 'Experimental: Lyra flags a holding for review at an 8% fall or an 18% gain (the same levels as Balanced).'],
  ])('%s shows the levels the portfolio cards use', (label, value, line) => {
    render(<Form />);
    fireEvent.click(screen.getByText(label));
    expect(screen.getByText(line).className).toContain('text-xs');
    // The same numbers the cards read: if the thresholds move, this line moves with them.
    const { cutLossPct, takeProfitPct } = thresholdsForRisk(value);
    expect(line).toContain(`${Math.abs(cutLossPct)}% fall`);
    expect(line).toContain(`${takeProfitPct}% gain`);
  });
});

describe('not signed in on an account build (V4-020)', () => {
  it('says so before any answer is given, with a 44px way to sign up, and asks the account for nothing', async () => {
    configured = true;
    document.cookie = 'lyra_demo=1; path=/';
    await openQuestion('profile');
    expect(screen.getByText('You are not signed in, so these answers are saved on this device only.')).toBeTruthy();
    const link = screen.getByText('Sign up to save them to an account');
    expect(link.getAttribute('href')).toBe('/auth/signup');
    expect(link.className).toContain('min-h-11');
    expect(fetched).not.toContain('/api/onboarding');
  });

  it('says nothing of the kind to someone who is signed in, or on a device-only build', async () => {
    configured = true;
    await openQuestion('profile');
    expect(screen.queryByText(/not signed in/)).toBeNull();
    expect(fetched).toContain('/api/onboarding');
    cleanup();

    configured = false;
    await openQuestion('profile');
    expect(screen.queryByText(/not signed in/)).toBeNull();
  });
});
