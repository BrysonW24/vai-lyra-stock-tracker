// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SimpleSetup } from '@/components/simple/SimpleSetup';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

const signedIn = { signedIn: true, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
});
