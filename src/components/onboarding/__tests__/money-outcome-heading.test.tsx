// @vitest-environment jsdom
/**
 * The money step's second screen asks "What you want most" once, as onboarding-money.html draws it: the
 * heading on screen names the list of outcomes, so a screen reader does not hear the question twice
 * (once as the heading, once as a hidden legend).
 */
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CapitalContextForm } from '@/components/onboarding/CapitalContextForm';
import type { CapitalContext } from '@/lib/onboarding';

afterEach(cleanup);

function Money() {
  const [capital, setCapital] = useState<CapitalContext>({});
  return <CapitalContextForm capital={capital} onChange={setCapital} onNext={() => {}} onClose={() => {}} />;
}

describe('onboarding money step: What you want most', () => {
  it('is said once, and that heading names the list of outcomes', () => {
    render(<Money />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getAllByText('What you want most')).toHaveLength(1);
    const heading = screen.getByRole('heading', { name: 'What you want most' });
    const group = screen.getByRole('group', { name: 'What you want most' });
    expect(group.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(group.querySelector('legend')).toBeNull();
    expect(screen.getByRole('radio', { name: /Portfolio growth/ })).toBeTruthy();
  });

  it('still chooses an outcome and clears it', () => {
    render(<Money />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('radio', { name: /Portfolio growth/ }));
    expect((screen.getByRole('radio', { name: /Portfolio growth/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Clear outcome' }));
    expect((screen.getByRole('radio', { name: /Portfolio growth/ }) as HTMLInputElement).checked).toBe(false);
  });
});
