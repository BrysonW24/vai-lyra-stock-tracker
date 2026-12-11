// @vitest-environment jsdom
/** The first setup screen names what is scanned in the mode it is shown in. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WelcomeHero } from '@/components/onboarding/WelcomeHero';
import { SETUP_PATHS } from '@/lib/onboarding';

const account = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => account.on }));

afterEach(cleanup);

const text = () => render(<WelcomeHero onChoosePath={() => {}} />).container.textContent;

describe('welcome wording', () => {
  it('promises no hourly scan on Solo', () => {
    account.on = false;
    const shown = text();
    expect(shown).toContain('US tech names Lyra scores from daily prices');
    expect(shown).not.toMatch(/hourly|scanned US tech/i);
  });

  it('does not call every scanned name tech on an account', () => {
    account.on = true;
    const shown = text();
    expect(shown).toContain('US names scanned about twice an hour');
    expect(shown).not.toMatch(/US tech/);
  });

  it('keeps the shared path description free of a sector', () => {
    expect(SETUP_PATHS.quick_start.description).not.toMatch(/\btech\b/i);
  });
});
