// @vitest-environment jsdom
/** Row 487 and V4-025: header status names an alert scan, and Solo has no scan chip. */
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

const shell = (signedOut: boolean, source = data) =>
  render(
    <AppShellClient data={source} viewMode="full" signedOut={signedOut}>
      <p>page</p>
    </AppShellClient>,
  );

describe('the header for someone with no account', () => {
  it('shows a Sign in link and none of the signed-in controls', () => {
    shell(true);
    expect(screen.queryByText('ALERT-BADGE')).toBeNull();
    expect(screen.queryByText('AVATAR')).toBeNull();
    expect(document.querySelector('[title^="Alert scan finished"]')).toBeNull();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
  });

  it('keeps the signed-in controls for a signed-in reader', () => {
    shell(false);
    expect(screen.getByText('ALERT-BADGE')).toBeTruthy();
    expect(screen.getByText('AVATAR')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
    const scan = document.querySelector('[title^="Alert scan finished"]') as HTMLElement;
    expect(scan.title).toContain('Prices show their own source read times.');
    expect(scan.title).toContain('score shown is recomputed on daily bars.');
    expect(scan.title).not.toContain('Live ·');
    expect(scan.querySelector('.animate-ping')).toBeNull();
  });

  it('does not claim an account scan in the Solo demo header', () => {
    shell(false, { ...data, generatedFrom: 'demo' } as DashboardData);
    expect(document.querySelector('[title^="Alert scan finished"]')).toBeNull();
    expect(document.querySelector('header')?.textContent).not.toContain('Scanned');
  });
});
