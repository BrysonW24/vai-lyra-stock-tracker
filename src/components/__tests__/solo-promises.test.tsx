// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import { SimpleSetup } from '@/components/simple/SimpleSetup';
import { WatchlistBuilder } from '@/components/onboarding/WatchlistBuilder';
import { scanTimeframe } from '@/lib/format';

/** Solo has no backend: it cannot send an alert and it does not score hourly bars. */

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function solo() {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
}

function configured() {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test-anon-key');
}

const status = { signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false };
const watching = [{ symbol: 'NVDA', lastPrice: 100, currency: 'USD', alertPcts: [-10] }];

describe('Solo promises nothing it cannot do', () => {
  it('offers no alert setup in Solo, and offers it with a backend', () => {
    solo();
    render(<SimpleSetup status={status} />);
    expect(screen.queryByText('Alert channels and times')).toBeNull();
    expect(screen.getByText('0 of 3 done')).toBeTruthy();
    cleanup();

    configured();
    render(<SimpleSetup status={status} />);
    expect(screen.getByText('Alert channels and times')).toBeTruthy();
  });

  it('shows no price-alert chips on the watchlist in Solo', () => {
    solo();
    render(<WatchlistBuilder watchlist={watching} onChange={() => {}} onNext={() => {}} />);
    expect(screen.queryByText('Notify')).toBeNull();
    expect(screen.queryByText('Notify at')).toBeNull();
    cleanup();

    configured();
    render(<WatchlistBuilder watchlist={watching} onChange={() => {}} onNext={() => {}} />);
    expect(screen.getByText('Notify at')).toBeTruthy();
  });

  it('names the true bars per mode: Solo daily, an account the run\'s own stored timeframe', () => {
    expect(scanTimeframe({ mode: 'solo', latestRun: { timeframe: '1h' } })).toBe('1D');
    expect(scanTimeframe({ mode: 'supabase', latestRun: { timeframe: '1h' } })).toBe('1H');
  });
});
