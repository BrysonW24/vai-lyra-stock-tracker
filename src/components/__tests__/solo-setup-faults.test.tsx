// @vitest-environment jsdom
/** Three Solo setup faults: a row that never ticked, a button naming a step that is not next, and
 * watch rule copy promising something fires. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

import { OperatorProfileForm } from '@/components/onboarding/OperatorProfileForm';
import { SimpleSetup } from '@/components/simple/SimpleSetup';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { WatchlistSource } from '@/components/watchlist/WatchlistIntro';
import { HowLyraWorks } from '@/components/HowLyraWorks';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';
import type { SetupStatus } from '@/lib/setup-status';

const status = {
  signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false,
} as unknown as SetupStatus;

const profileLink = () => screen.queryByRole('link', { name: /set your goal and risk.*tunes every read/i });

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
    },
  });
});
afterEach(cleanup);

describe('Solo setup', () => {
  it('opens the beginner guide first without counting a reading link as an answered setup question', () => {
    render(<SimpleSetup status={status} />);
    const guide = screen.getByRole('link', { name: /Learn the basics \(5 min\)/i });
    expect(guide.getAttribute('href')).toBe('/education');
    expect(guide.closest('li')).toBe(screen.getAllByRole('listitem')[0]);
    expect(screen.getByText('0 of 3 done')).toBeTruthy();
  });

  it('ticks goal and risk once they are answered on this device', () => {
    saveOnboardingSummary({
      onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, riskComfort: 'conservative',
    });
    render(<SimpleSetup status={status} />);
    expect(profileLink()).toBeNull();
  });

  it('does not tick it for a record holding no answer', () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 1 });
    render(<SimpleSetup status={status} />);
    expect(profileLink()).not.toBeNull();
  });

  it('names the button for what it does when only one question is open', () => {
    const profile = {
      tradedBefore: 'no', beginnerMotivation: 'grow_savings', beginnerKnowledge: 'scratch', beginnerInvolvement: 'weekly',
      beginnerLearningStyle: 'plain_english', beginnerHorizon: 'unsure', experienceLevel: 'beginner',
      investingStyle: 'learning', primaryGoal: 'build_discipline', preferredTimeframe: 'weekly', riskComfort: 'conservative',
    } as const;
    render(<OperatorProfileForm profile={profile} onChange={() => {}} onNext={() => {}} nextLabel="Save answers" />);
    expect(screen.queryByText(/market universe/i)).toBeNull();
    expect(screen.getByText('Save answers')).toBeTruthy();
  });

  it('promises no firing on a build that sends nothing', () => {
    const { container } = render(<><AddWatchRuleForm /><WatchlistSource closeDay={null} soloMode /></>);
    expect(container.textContent).not.toMatch(/to fire|Triggers when/);
    // That Solo sends no alerts is said on How it works, where the line under the list leads.
    const section = render(<HowLyraWorks />).container.querySelector('#watchlist-portfolio');
    expect(section?.textContent).toMatch(/sends no alerts/i);
    expect(section?.textContent).not.toMatch(/to fire|Triggers when/);
  });
});
