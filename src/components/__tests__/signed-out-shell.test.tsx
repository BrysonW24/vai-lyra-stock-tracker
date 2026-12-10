// @vitest-environment jsdom
/** Row 487: a visitor with no account on /updates or /whats-new does not see a Live chip, alert badge or avatar. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellClient } from '@/components/AppShellClient';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ usePathname: () => '/updates', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/DemoConversionCta', () => ({ DemoConversionCta: () => null }));
vi.mock('@/components/AiTrialSplash', () => ({ AiTrialSplash: () => null }));
vi.mock('@/components/AlertStatusBadge', () => ({ AlertStatusBadge: () => <span>ALERT-BADGE</span> }));
vi.mock('@/components/AccountMenu', () => ({ AccountMenu: () => <span>AVATAR</span> }));
vi.mock('@/components/TickerQuickSearch', () => ({ TickerQuickSearch: () => null }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));

const data = {
  generatedFrom: 'supabase',
  latestRun: { finishedAt: new Date().toISOString(), status: 'success', timeframe: '1h' },
} as unknown as DashboardData;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

const shell = (signedOut: boolean) =>
  render(
    <AppShellClient data={data} viewMode="full" signedOut={signedOut}>
      <p>page</p>
    </AppShellClient>,
  );

describe('the header for someone with no account', () => {
  it('shows a Sign in link and none of the signed-in controls', () => {
    shell(true);
    expect(screen.queryByText('ALERT-BADGE')).toBeNull();
    expect(screen.queryByText('AVATAR')).toBeNull();
    expect(document.querySelector('[title^="Live ·"]')).toBeNull();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
  });

  it('keeps the signed-in controls for a signed-in reader', () => {
    shell(false);
    expect(screen.getByText('ALERT-BADGE')).toBeTruthy();
    expect(screen.getByText('AVATAR')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
  });
});
