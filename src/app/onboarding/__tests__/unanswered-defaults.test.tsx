// @vitest-environment jsdom
/**
 * Setup used to arrive with experience, style, goal, timeframe and risk already selected, and saved
 * them as the person's answers. An untouched question is not an answer.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { OperatorProfileForm } from '@/components/onboarding/OperatorProfileForm';
import { calculateSetupCompleteness, createInitialOnboardingState } from '@/lib/onboarding';
import { computeNextBestActions } from '@/lib/next-best-actions';

afterEach(cleanup);

const fresh = () => createInitialOnboardingState('full_setup');

describe('untouched setup defaults', () => {
  it('carries no risk, timeframe or other answer before the person picks one', () => {
    expect(fresh().profile).toEqual({});
  });

  it('keeps Next locked after only the "traded before" question', () => {
    render(<OperatorProfileForm profile={{ ...fresh().profile!, tradedBefore: 'yes' }} onChange={() => {}} onNext={() => {}} />);
    const next = screen.getByRole('button', { name: /answer 5 more to continue/i }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Balanced' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'Daily' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('still counts the profile step as answered for someone new to trading', () => {
    const untouched = calculateSetupCompleteness(fresh()).percentage;
    const beginner = calculateSetupCompleteness({ ...fresh(), profile: { tradedBefore: 'no' } }).percentage;
    expect(beginner).toBeGreaterThan(untouched);
  });

  it('does not call an unchosen risk level "your" comfort zone', () => {
    const [action] = computeNextBestActions({
      signals: [],
      watchlist: [],
      portfolio: [{ symbol: 'NVDA', marketValue: 80, unrealisedPnl: -20 }],
      profile: {},
    });
    expect(action.detail).not.toMatch(/balanced|comfort zone/i);
    expect(action.detail).toMatch(/past the 8% line by lyra's default/i);
  });
});
