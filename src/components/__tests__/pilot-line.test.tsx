// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InterestChecklist } from '@/components/preferences/InterestChecklist';
import { TickerNotScanned } from '@/components/TickerNotScanned';
import { MarketReadView } from '@/components/updates/MarketReadView';
import { SoloMarketReadView } from '@/components/updates/SoloMarketRead';
import { PILOT_LINE } from '@/lib/circle/ui';
import { PILOT_OPENING } from '@/lib/pilot';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/' }));

afterEach(cleanup);

describe('the screens that state coverage', () => {
  it('open with the same words the Telegram pilot line does', () => {
    expect(PILOT_LINE.startsWith(`${PILOT_OPENING} `)).toBe(true);
    for (const screen of [
      <InterestChecklist key="setup" value={[]} onChange={() => {}} />,
      <TickerNotScanned key="ticker" symbol="ZZZZ" scannedCount={12} examples={[]} />,
      <MarketReadView key="updates" read={null} available />,
      <SoloMarketReadView key="solo-updates" read={null} />,
    ]) {
      expect(render(screen).container.textContent).toContain(PILOT_OPENING);
      cleanup();
    }
  });
});
