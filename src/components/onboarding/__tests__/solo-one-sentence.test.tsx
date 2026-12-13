// @vitest-environment jsdom
/** Solo setup states the coverage caveat once, on the market-universe step. */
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
    ['welcome', <WelcomeHero key="w" onChoosePath={() => {}} />, false],
    ['universe', <MarketUniverseSelector key="u" selection={{} as never} onChange={() => {}} onNext={() => {}} />, true],
    ['summary', <SetupSummaryCard key="s" state={{ watchlist: [], portfolio: [] } as never} onFinish={() => {}} />, false],
  ])('is only on the universe step, not %s', (_name, screen, expected) => {
    expect(render(screen).container.textContent?.includes(SOLO_SCORED)).toBe(expected);
  });
});
