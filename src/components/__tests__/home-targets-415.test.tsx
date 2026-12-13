// @vitest-environment jsdom
/** Row 415 (second pass): Home's Dismiss buttons and the "All catalysts" link are 44px targets on a phone. */
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));
vi.mock('@/components/AiInsightStep', () => ({ AiInsightStep: () => null }));

import { AiOfferCard } from '@/components/AiOfferCard';
import { CatalystCountdown } from '@/components/CatalystCountdown';
import { GettingStartedBanner } from '@/components/GettingStartedBanner';
import { RatingPrompt } from '@/components/RatingPrompt';
import { WatchlistTriggerBoard } from '@/components/WatchlistTriggerBoard';
import type { WatchlistRow } from '@/types/scanner';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.history.pushState({}, '', '/');
});

describe('Dismiss buttons on a phone', () => {
  it('the AI offer card dismiss is 44px (h-11 w-11) below the sm breakpoint', async () => {
    window.localStorage.removeItem('lyra.aiOffer.dismissed');
    const { container } = render(<AiOfferCard />);
    await waitFor(() => expect(container.querySelector('button[aria-label="Dismiss"]')).toBeTruthy());
    const cls = container.querySelector('button[aria-label="Dismiss"]')!.className;
    expect(cls).toContain('h-11');
    expect(cls).toContain('w-11');
    expect(cls).not.toMatch(/(^|\s)h-6(\s|$)/);
  });
});

describe('the other Home targets', () => {
  it('the getting-started banner dismiss is 44px on a phone and its text clears it', async () => {
    window.localStorage.setItem('lyra.tourSeen', 'true');
    const { container } = render(<GettingStartedBanner />);
    await waitFor(() => expect(container.querySelector('button[aria-label="Dismiss"]')).toBeTruthy());
    const cls = container.querySelector('button[aria-label="Dismiss"]')!.className;
    expect(cls).toContain('h-11');
    expect(cls).toContain('w-11');
    expect(container.querySelector('div.min-w-0')!.className).toContain('pr-11');
  });

  it('the rating prompt dismiss is 44px on a phone', async () => {
    window.history.pushState({}, '', '/?rate=now');
    const { container } = render(<RatingPrompt />);
    await waitFor(() => expect(container.querySelector('button[aria-label="Dismiss"]')).toBeTruthy());
    expect(container.querySelector('button[aria-label="Dismiss"]')!.className).toMatch(/min-h-\[44px\]/);
  });

  it('the All catalysts link is a 44px target with 12px text', () => {
    const { container } = render(<CatalystCountdown events={[]} />);
    const link = [...container.querySelectorAll('a')].find((a) => /All catalysts/.test(a.textContent ?? ''));
    expect(link).toBeTruthy();
    expect(link!.className).toMatch(/min-h-\[44px\]/);
    expect(link!.className).toContain('text-xs');
    expect(link!.className).not.toMatch(/text-\[10px\]/);
  });

  it('a watchlist ticker link is a 44px target', () => {
    const row = {
      symbol: 'AMD', companyName: 'AMD', category: 'Chips', targetBuyZone: 100, currentPrice: NaN, distanceToTarget: 0, signalScore: 0, scoreDelta: 0,
      signalStatus: 'neutral', triggerState: 'not_ready', targetSignalScore: 60, scanned: false, rsi: NaN, macdHistogram: NaN, volumeRatio: NaN,
      alertStatus: '', notes: '', explanation: {},
    } as unknown as WatchlistRow;
    const { container } = render(<WatchlistTriggerBoard rows={[row]} />);
    const link = container.querySelector('a[href="/tickers/AMD"]');
    expect(link).toBeTruthy();
    expect(link!.className).toMatch(/min-h-\[44px\]/);
  });
});
