/**
 * Rows 467 and 470: the six-slide tour is retired. An old link to /onboarding/activation lands on
 * setup, and the tour no longer renders.
 */
import { describe, expect, it, vi } from 'vitest';

const redirect = vi.hoisted(() =>
  vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  }),
);
vi.mock('next/navigation', () => ({ redirect }));

import ActivationPage from '@/app/onboarding/activation/page';

describe('/onboarding/activation', () => {
  it('sends an old link or bookmark to setup instead of the tour', () => {
    expect(() => ActivationPage()).toThrow('NEXT_REDIRECT /onboarding');
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledWith('/onboarding');
  });
});
