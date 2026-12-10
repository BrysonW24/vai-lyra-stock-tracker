// @vitest-environment jsdom
/** Every Solo setup screen says what Solo scores in the same words. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarketUniverseSelector } from '@/components/onboarding/MarketUniverseSelector';
import { SetupSummaryCard } from '@/components/onboarding/SetupSummaryCard';
import { WelcomeHero } from '@/components/onboarding/WelcomeHero';
import { SOLO_SCORED } from '@/lib/onboarding';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false }));

afterEach(cleanup);

describe('the Solo sentence', () => {
  it('mentions the sample fallback', () => {
    expect(SOLO_SCORED).toMatch(/sample scores/);
  });

  it.each([
    ['welcome', <WelcomeHero key="w" onChoosePath={() => {}} />],
    ['universe', <MarketUniverseSelector key="u" selection={{} as never} onChange={() => {}} onNext={() => {}} />],
    ['summary', <SetupSummaryCard key="s" state={{ watchlist: [], portfolio: [] } as never} onFinish={() => {}} />],
  ])('is on the %s step', (_name, screen) => {
    expect(render(screen).container.textContent).toContain(SOLO_SCORED);
  });
});
