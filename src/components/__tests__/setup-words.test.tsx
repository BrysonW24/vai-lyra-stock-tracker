// @vitest-environment jsdom
/** Setup and home words that stated more than the code does. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignalTable } from '@/components/SignalTable';
import { SimpleScores } from '@/components/simple/SimpleScores';
import { demoDashboardData } from '@/lib/demo-data';
import { MarketUniverseSelector } from '@/components/onboarding/MarketUniverseSelector';
import { SOLO_SCORED } from '@/lib/onboarding';
import { PILOT_OPENING } from '@/lib/pilot';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
afterEach(cleanup);

describe('setup and home words', () => {
  it('says Lyra is in pilot once on the home screen, not under the Scores card and again above the table', () => {
    const text = render(<><SimpleScores data={{ ...demoDashboardData, generatedFrom: 'supabase' }} /><SignalTable signals={demoDashboardData.signals} pilotLine={false} /></>).container.textContent ?? '';
    expect(text.split(PILOT_OPENING).length - 1).toBe(1);
  });

  it('keeps the pilot line on the radar page, where the table is the only count', () => {
    expect(render(<SignalTable signals={demoDashboardData.signals} />).container.textContent).toContain(PILOT_OPENING);
  });

  it('does not call hand-written sample scores computed, and does not say the scan is hourly', () => {
    expect(SOLO_SCORED).toContain('written by hand');
    expect(SOLO_SCORED).toMatch(/sample scores/);
  });

  it('does not say the scan is hourly on the setup screen: it runs at 17 and 47 past', () => {
    const text = render(<MarketUniverseSelector selection={{} as never} onChange={() => {}} onNext={() => {}} />).container.textContent ?? '';
    expect(text).not.toMatch(/hourly/i);
  });
});
