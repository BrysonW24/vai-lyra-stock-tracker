// @vitest-environment jsdom
/** The welcome subtitle and the product tour claim only what the mode they are shown in scans. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductTour } from '@/components/ProductTour';
import { WelcomeHero } from '@/components/onboarding/WelcomeHero';
import { SOLO_SCORED } from '@/lib/onboarding';

const account = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => account.on }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const radarStep = () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  Object.defineProperty(window, 'localStorage', { configurable: true, value: localStorage });
  const view = render(<ProductTour />);
  fireEvent.click(screen.getByText('Next'));
  expect(screen.getByRole('heading', { name: 'Each name gets a score' })).toBeTruthy();
  return view.container.textContent;
};

describe('coverage wording per mode', () => {
  it('claims no major US tech coverage in the Solo subtitle', () => {
    account.on = false;
    const shown = render(<WelcomeHero onChoosePath={() => {}} />).container.textContent;
    expect(shown).toContain('beside the names Lyra scores');
    expect(shown).toContain('US tech names Lyra scores from daily prices');
    expect(shown).not.toMatch(/major US tech|momentum changes/i);
  });

  it('says what Solo scores on the tour', () => {
    account.on = false;
    const shown = radarStep();
    expect(shown).toContain(SOLO_SCORED);
    expect(shown).not.toMatch(/every US tech|hourly/i);
  });

  it('names the hourly US scan on the account tour', () => {
    account.on = true;
    const shown = radarStep();
    expect(shown).toContain('Each US name in the scan, about twice an hour,');
    expect(shown).not.toMatch(/US tech/);
  });
});
