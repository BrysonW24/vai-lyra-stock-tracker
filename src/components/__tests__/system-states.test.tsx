// @vitest-environment jsdom
/**
 * The system states as system-states.html draws them: one plain line, one button, at most one quiet
 * link, nothing red, and no builder words ("render", "at the root", "surfaces").
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/nope' }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import NotFound from '@/app/not-found';
import ErrorBoundary from '@/app/error';
import GlobalError from '@/app/global-error';
import { OfflineBanner } from '@/components/OfflineBanner';
import { LoadingWatchdog, LOADING_PATIENCE_MS } from '@/components/LoadingWatchdog';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const BUILDER_WORDS = /render|at the root|surfaces|stale|Something broke/i;

describe('page not found', () => {
  it('says one line, offers Home as the button and Signal Radar as a quiet link, and keeps the search', () => {
    render(<NotFound />);
    expect(screen.getByRole('heading', { name: 'That page does not exist' })).toBeTruthy();
    expect(screen.getByText('The link may be old.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to Home' }).getAttribute('href')).toBe('/');
    // The scan by the name its tab and heading use (ruled 21 Dec), not the render's older Signal Radar.
    expect(screen.getByRole('link', { name: "Open Today's scan" }).getAttribute('href')).toBe('/radar');
    expect(screen.getByLabelText('Search a ticker')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(BUILDER_WORDS);
  });
});

describe('a page that hit a problem', () => {
  it('offers Try again, which re-renders, and Home as a quiet link, with the reference when there is one', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reset = vi.fn();
    const error = Object.assign(new Error('boom'), { digest: '4f2a91' });
    render(<ErrorBoundary error={error} reset={reset} />);
    expect(screen.getByRole('heading', { name: 'This page hit a problem' })).toBeTruthy();
    expect(screen.getByText('The rest of Lyra is working.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Back to Home' }).getAttribute('href')).toBe('/');
    expect(screen.getByText('Reference 4f2a91')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(BUILDER_WORDS);
  });

  it('prints no reference when the error has none', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary error={new Error('boom')} reset={() => {}} />);
    expect(screen.queryByText(/Reference/)).toBeNull();
  });

  it('after a deploy removed the page files, keeps the title and gives the short hint and Reload', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = Object.assign(new Error('Loading chunk 123 failed.'), { name: 'ChunkLoadError' });
    render(<ErrorBoundary error={error} reset={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Lyra could not load part of this page' })).toBeTruthy();
    expect(screen.getByText('Lyra may have just been updated.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });
});

describe('the whole app failing', () => {
  it('says Lyra could not start, offers Reload Lyra, and uses no builder words', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = Object.assign(new Error('boom'), { digest: '9c07d2' });
    render(<GlobalError error={error} reset={() => {}} />, { container: document.documentElement });
    expect(screen.getByRole('heading', { name: 'Lyra could not start' })).toBeTruthy();
    expect(screen.getByText('Reloading usually fixes it.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload Lyra' })).toBeTruthy();
    expect(screen.getByText('Reference 9c07d2')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(BUILDER_WORDS);
  });
});

describe('offline', () => {
  it('says so in two short lines and offers Try again; it clears by itself when back online', () => {
    const online = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    render(<OfflineBanner />);
    expect(screen.getByText('You are offline.')).toBeTruthy();
    expect(screen.getByText('Prices and scores will not update until you are back.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    online.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event('online')));
    expect(screen.queryByText('You are offline.')).toBeNull();
  });
});

describe('a slow load', () => {
  it('after the wait, says it in two lines with one Reload button', () => {
    vi.useFakeTimers();
    render(<LoadingWatchdog />);
    act(() => void vi.advanceTimersByTime(LOADING_PATIENCE_MS + 1));
    expect(screen.getByText('Taking longer than usual.')).toBeTruthy();
    expect(screen.getByText('Lyra may have just been updated.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });
});
