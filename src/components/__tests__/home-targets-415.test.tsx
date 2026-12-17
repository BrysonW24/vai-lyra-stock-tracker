// @vitest-environment jsdom
/** Row 415 (second pass): Home's Dismiss buttons and the countdown's calendar link are 44px targets on a phone. */
import { cleanup, render, waitFor, fireEvent, screen } from '@testing-library/react';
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
  it('the setup row can be put away, with 44px targets', async () => {
    window.localStorage.setItem('lyra.tourSeen', 'true');
    render(<GettingStartedBanner />);
    fireEvent.click(await screen.findByText('Finish setting up'));
    const hide = screen.getByRole('button', { name: 'Hide this' });
    expect(hide.className).toContain('min-h-11');
    expect(screen.getByRole('link', { name: 'Set up Lyra' }).className).toContain('min-h-11');
    fireEvent.click(hide);
    expect(screen.queryByText('Finish setting up')).toBeNull();
    expect(window.localStorage.getItem('lyra.gettingStartedDismissed')).toBe('true');
    window.localStorage.removeItem('lyra.gettingStartedDismissed');
  });

  it('the rating prompt dismiss is 44px on a phone', async () => {
    window.history.pushState({}, '', '/?rate=now');
    const { container } = render(<RatingPrompt />);
    await waitFor(() => expect(container.querySelector('button[aria-label="Dismiss"]')).toBeTruthy());
    expect(container.querySelector('button[aria-label="Dismiss"]')!.className).toMatch(/min-h-\[44px\]/);
  });

  // The countdown's old "All catalysts" text link pointed at a widget that is off by default; its
  // header arrow now opens the calendar, a 44px square with its name for a screen reader.
  it('the countdown\'s calendar link is a 44px target', () => {
    const { container } = render(<CatalystCountdown events={[]} />);
    const link = container.querySelector('a[href="/calendar"]');
    expect(link).toBeTruthy();
    expect(link!.className).toContain('min-h-11');
    expect(link!.className).toContain('min-w-11');
    expect(link!.textContent).toBe('Open the calendar');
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
