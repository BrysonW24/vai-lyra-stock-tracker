// @vitest-environment jsdom
// look-around-v3.html, frame 8: the first-run questions leave out what the device already had.

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialOnboardingState, type OnboardingState } from '@/lib/onboarding';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('@/components/onboarding/TickerLookupInput', () => ({
  TickerLookupInput: ({ placeholder }: { placeholder?: string }) => <input aria-label="Ticker or company name" placeholder={placeholder} />,
}));

import { FirstAnswers } from '../FirstAnswers';

afterEach(cleanup);

const HELD = [{ symbol: 'AAA.AX', quantity: 10, averageBuyPrice: 20 }];
const WATCHED = [{ symbol: 'EEE' }];

/** The question at `first` on an account; returns what the screen hands back on each move. */
function at(first: number, change: Partial<OnboardingState>) {
  const moves: OnboardingState[] = [];
  const state: OnboardingState = { ...createInitialOnboardingState('full_setup'), firstQuestion: first, ...change };
  render(
    <FirstAnswers state={state} update={(next) => moves.push(next)} held={null} busy={false} device={false} error={null}
      back={() => {}} finish={() => {}} skipSetup={() => {}} />,
  );
  return moves;
}
const bar = () => screen.getByRole('progressbar', { name: 'Question' }).getAttribute('aria-valuetext');

describe('questions the device already answered', () => {
  const all = { have: ['markets', 'holdings', 'watchlist'] as OnboardingState['have'], portfolio: HELD, watchlist: WATCHED };

  it('after risk comes alerts: company sizes, names and holdings are not asked', () => {
    const moves = at(4, all);
    expect(bar()).toBe('Question 5 of 6');
    fireEvent.click(screen.getByRole('radio', { name: /^Balanced/ }));
    expect(moves.at(-1)?.firstQuestion).toBe(8);
    expect(moves.at(-1)?.portfolio).toEqual(HELD);
    expect(moves.at(-1)?.watchlist).toEqual(WATCHED);
  });

  it('back from alerts returns to risk, and alerts is the sixth of six', () => {
    const moves = at(8, all);
    expect(bar()).toBe('Question 6 of 6');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(moves.at(-1)?.firstQuestion).toBe(4);
  });

  it('names only: company sizes is asked, then holdings', () => {
    const moves = at(5, { have: ['watchlist'], watchlist: WATCHED });
    expect(bar()).toBe('Question 6 of 8');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(moves.at(-1)?.firstQuestion).toBe(7);
    expect(moves.at(-1)?.watchlist).toEqual(WATCHED);
  });

  it('someone who has never traded keeps the holdings this device brought', () => {
    const moves = at(4, { ...all, profile: { tradedBefore: 'no', experienceLevel: 'beginner' } });
    fireEvent.click(screen.getByRole('radio', { name: /^Balanced/ }));
    expect(moves.at(-1)?.firstQuestion).toBe(8);
    expect(moves.at(-1)?.portfolio).toEqual(HELD);
  });

  it('nothing brought: every question is asked, nine on an account', () => {
    const moves = at(4, {});
    expect(bar()).toBe('Question 5 of 9');
    fireEvent.click(screen.getByRole('radio', { name: /^Balanced/ }));
    expect(moves.at(-1)?.firstQuestion).toBe(5);
  });
});
