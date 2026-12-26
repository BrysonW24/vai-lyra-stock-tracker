// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SimpleSetup } from '@/components/simple/SimpleSetup';
import { FINISH_SETUP_HREF, FINISH_SETUP_ID } from '@/lib/onboarding-beat';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

const signedIn = { signedIn: true, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the setup row', () => {
  const open = () => {
    const summary = JSON.stringify({ onboarded: true, tradedBefore: 'yes', portfolioCount: 1, watchlistCount: 0, skipped: ['profile', 'markets', 'alerts'] });
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'lyra.onboarding.summary' ? summary : null), setItem: () => {}, removeItem: () => {} });
    render(<SimpleSetup status={{ ...signedIn, hasPortfolio: true }} />);
    return document.getElementById(FINISH_SETUP_ID) as HTMLDetailsElement;
  };
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('is open for someone setup sent to it, and closed for anyone else', () => {
    expect(open().open).toBe(false);
    cleanup();
    window.history.replaceState(null, '', FINISH_SETUP_HREF);
    expect(open().open).toBe(true);
  });
});

describe('the setup count draws once for a signed-in reader', () => {
  it('shows no total until this browser has been read, then the whole one', () => {
    const summary = JSON.stringify({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, skipped: ['markets', 'strategy', 'capital'] });
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'lyra.onboarding.summary' ? summary : null), setItem: () => {}, removeItem: () => {} });

    const first = renderToStaticMarkup(<SimpleSetup status={signedIn} />);
    expect(first).toContain('data-skeleton');
    expect(first).not.toMatch(/\d+ of \d+|done/);

    render(<SimpleSetup status={signedIn} />);
    expect(screen.getByText(/of 7 done/)).toBeTruthy();
  });

  it('offers the first money goal, counts it once saved, and leaves it out when it was not read', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    const done = { signedIn: true, profileComplete: true, hasPortfolio: true, hasWatchlist: true, hasNotifications: true };
    // Everything else is set up: the row is still there, in the first drawing too, because there is no goal.
    expect(renderToStaticMarkup(<SimpleSetup status={{ ...done, goal: 'none' }} />)).not.toContain('data-setup-if="skipped"');
    render(<SimpleSetup status={{ ...done, goal: 'none' }} />);
    expect(screen.getByRole('link', { name: /Set a money goal/ }).getAttribute('href')).toBe('/goal/set');
    expect(screen.getByText('4 of 5 done')).toBeTruthy();
    cleanup();
    expect(render(<SimpleSetup status={{ ...done, goal: 'saved' }} />).container.innerHTML).toBe('');
    cleanup();
    render(<SimpleSetup status={signedIn} />);
    expect(screen.queryByText('Set a money goal')).toBeNull();
  });
});
