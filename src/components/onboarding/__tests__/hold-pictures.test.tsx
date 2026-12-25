// @vitest-environment jsdom
/** "How long do you hold?" (around-the-core-2026-12-25.html, number 3): one question, three pictures, and older answers kept. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupSection } from '@/lib/knows/sections';
import type { OperatorProfile } from '@/lib/onboarding';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import { OperatorProfileForm } from '../OperatorProfileForm';

afterEach(cleanup);

/** An answer from before the pictures, which none of them stands for. */
const OLDER = {
  tradedBefore: 'yes', experienceLevel: 'advanced', investingStyle: 'swing_trader', primaryGoal: 'manage_risk', preferredTimeframe: 'weekly', riskComfort: 'balanced',
} as const;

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

  it('asks with three pictures and Not sure yet, and picks none for an older answer', () => {
    render(<Form start={OLDER} />);
    const answers = [/^Years/, /^A few months/, /^Days/, /^Not sure yet/].map((name) => screen.getByRole('button', { name }));
    expect(answers.map((answer) => answer.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'false']);
    expect(document.querySelectorAll('svg[data-hold]')).toHaveLength(3);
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
    expect(said('swing_trader', 'weekly')).toEqual(['Style: swing trader', 'Time frame: weekly']);
    expect(said('learning', 'weekly')).toEqual(['You hold for: Not sure yet', 'Time frame: weekly']);
  });
});
