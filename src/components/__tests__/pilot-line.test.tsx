// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleScores } from '@/components/simple/SimpleScores';
import { MarketUniverseSelector } from '@/components/onboarding/MarketUniverseSelector';
import { SignalTable } from '@/components/SignalTable';
import { demoDashboardData } from '@/lib/demo-data';
import { InterestChecklist } from '@/components/preferences/InterestChecklist';
import { TickerNotScanned } from '@/components/TickerNotScanned';
import { MarketReadView } from '@/components/updates/MarketReadView';
import { SoloMarketReadView } from '@/components/updates/SoloMarketRead';
import { PILOT_LINE } from '@/lib/circle/ui';
import { PILOT_OPENING } from '@/lib/pilot';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

afterEach(cleanup);

describe('the screens that state coverage', () => {
  it('open with the same words the Telegram pilot line does', () => {
    expect(PILOT_LINE.startsWith(`${PILOT_OPENING} `)).toBe(true);
    for (const screen of [
      <MarketReadView key="updates" read={null} available />,
      <SoloMarketReadView key="solo-updates" read={null} />,
      <SimpleScores key="home-scores" data={{ ...demoDashboardData, generatedFrom: 'supabase' }} />,
      <SignalTable key="radar" signals={demoDashboardData.signals} />,
      <MarketUniverseSelector key="universe" selection={{} as never} onChange={() => {}} onNext={() => {}} />,
    ]) {
      expect(render(screen).container.textContent).toContain(PILOT_OPENING);
      cleanup();
    }
  });
  it('keeps the setup size choices from repeating the pilot caveat', () => {
    const text = render(<InterestChecklist value={[]} onChange={() => {}} />).container.textContent ?? '';
    expect(text).not.toContain(PILOT_OPENING);
    expect(text).toContain('do not add names to Lyra');
  });
});

describe('the unknown-ticker page (V4-078)', () => {
  it('says plainly it does not cover the name, offers search, and uses neither pilot nor universe', () => {
    const text = render(<TickerNotScanned symbol="ZZZZ" scannedCount={12} examples={[]} />).container.textContent ?? '';
    expect(text).toContain("We don't cover ZZZZ yet");
    expect(text).not.toMatch(/pilot|universe/i);
    expect(document.querySelector('input')).toBeTruthy();
  });
  it('does not invent a coverage count when an older run has none', () => {
    const text = render(<TickerNotScanned symbol="ZZZZ" examples={[]} />).container.textContent ?? '';
    expect(text).toContain('Coverage counts are unavailable for the last completed scan.');
    expect(text).not.toMatch(/score for the 0 names|scores 0 of/i);
  });
});
