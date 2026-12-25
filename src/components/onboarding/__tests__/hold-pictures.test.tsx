// @vitest-environment jsdom
/** "How long do you hold?" (around-the-core-2026-12-25.html, number 3): one question, three pictures, and older answers kept. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupSection } from '@/lib/knows/sections';
import { createInitialOnboardingState, type OnboardingState, type OperatorProfile } from '@/lib/onboarding';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import { FirstAnswers } from '../FirstAnswers';
import { OperatorProfileForm } from '../OperatorProfileForm';

afterEach(cleanup);

/** An answer from before the pictures, which none of them stands for. */
const OLDER = {
  tradedBefore: 'yes', experienceLevel: 'advanced', investingStyle: 'swing_trader', primaryGoal: 'manage_risk', preferredTimeframe: 'weekly', riskComfort: 'balanced',
} as const;

function firstRun(firstQuestion: number, profile: OperatorProfile = {}) {
  const moves: OnboardingState[] = [];
  const state: OnboardingState = { ...createInitialOnboardingState('full_setup'), firstQuestion, profile };
  render(
    <FirstAnswers state={state} update={(next) => moves.push(next)} held={null} busy={false} device={false} error={null}
      back={() => {}} finish={() => {}} skipSetup={() => {}} />,
  );
  return moves;
}
const chosen = () => screen.getAllByRole('radio').filter((row) => row.getAttribute('aria-checked') === 'true').map((row) => row.textContent);

describe('the first run', () => {
  it('asks with three pictures and Not sure yet, and one tap goes on to what matters most', () => {
    const moves = firstRun(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('How long do you hold?');
    expect(screen.getAllByRole('radio').map((row) => row.textContent)).toEqual(['YearsBuy and leave it', 'A few monthsRide a move', 'DaysIn and out', 'Not sure yet']);
    expect(document.querySelectorAll('[role="radio"] svg[data-hold]')).toHaveLength(3);
    expect(chosen()).toEqual([]);
    fireEvent.click(screen.getByRole('radio', { name: /^Years/ }));
    expect(moves.at(-1)).toMatchObject({ firstQuestion: 2, profile: { investingStyle: 'long_term', preferredTimeframe: 'long_term' } });
  });

  it('never asks the time frame: what matters most goes on to risk, and Back returns', () => {
    const moves = firstRun(2);
    fireEvent.click(screen.getByRole('radio', { name: /^Manage risk/ }));
    expect(moves.at(-1)?.firstQuestion).toBe(4);
    cleanup();
    const back = firstRun(4);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(back.at(-1)?.firstQuestion).toBe(2);
  });

  it('a setup left on the old time frame question opens on risk, with its answers', () => {
    const moves = firstRun(3, { tradedBefore: 'yes', investingStyle: 'swing_trader' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('How much risk?');
    fireEvent.click(screen.getByRole('radio', { name: /^Balanced/ }));
    expect(moves.at(-1)).toMatchObject({ firstQuestion: 5, profile: { investingStyle: 'swing_trader', riskComfort: 'balanced' } });
  });

  it('chooses no picture for an older answer, and Skip leaves it saved', () => {
    const moves = firstRun(1, OLDER);
    expect(chosen()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(moves.at(-1)?.profile).toEqual(OLDER);
  });

  it('Skip on a chosen picture takes that answer back', () => {
    const moves = firstRun(1, { tradedBefore: 'yes', investingStyle: 'long_term', preferredTimeframe: 'long_term' });
    expect(chosen()).toEqual(['YearsBuy and leave it']);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(moves.at(-1)?.profile).toEqual({ tradedBefore: 'yes' });
  });
});

describe('Change my setup', () => {
  const kept = vi.fn();
  function Form({ start }: { start: OperatorProfile }) {
    const [profile, setProfile] = useState(start);
    return <OperatorProfileForm profile={profile} onChange={setProfile} onNext={() => kept(profile)} nextLabel="Save answers" revisiting holdPictures />;
  }

  it('says an older answer, and saves it unchanged when no picture is tapped', () => {
    render(<Form start={OLDER} />);
    expect(screen.getByText('Your saved answer: Swing trader, Weekly.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Swing trader' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save answers' }));
    expect(kept).toHaveBeenLastCalledWith(OLDER);
  });

  it('a tapped picture replaces it, and the older words go', () => {
    render(<Form start={OLDER} />);
    fireEvent.click(screen.getByRole('button', { name: /^Days/ }));
    expect(screen.queryByText(/Your saved answer/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save answers' }));
    expect(kept).toHaveBeenLastCalledWith({ ...OLDER, investingStyle: 'swing_trader', preferredTimeframe: 'daily' });
  });
});

describe('What Lyra knows', () => {
  const said = (investingStyle: string, preferredTimeframe: string | null) => {
    const section = setupSection({ investingStyle, preferredTimeframe }, 'account');
    return 'facts' in section ? section.facts?.map(({ label, value }) => `${label}: ${value}`) : null;
  };

  it('says the answer in the words it was given in', () => {
    expect(said('momentum_trader', 'monthly')).toEqual(['You hold for: A few months']);
    expect(said('learning', null)).toEqual(['You hold for: Not sure yet']);
  });

  it('still says an older answer as it was given', () => {
    expect(said('swing_trader', 'weekly')).toEqual(['Style: Swing trader', 'Time frame: Weekly']);
    expect(said('learning', 'weekly')).toEqual(['You hold for: Not sure yet', 'Time frame: Weekly']);
  });
});
