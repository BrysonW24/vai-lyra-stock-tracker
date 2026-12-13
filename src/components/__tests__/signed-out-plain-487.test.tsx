// @vitest-environment jsdom
/**
 * Row 487 (V5B-059). Signed out, /updates and /whats-new still drew the app around the page: the
 * search, the Simple / Full switch, the side rail and the bottom bar. Someone with no account now
 * gets a plain page: the logo, Create account and Sign in.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellClient } from '@/components/AppShellClient';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ usePathname: () => '/whats-new', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/DemoConversionCta', () => ({ DemoConversionCta: () => null }));
vi.mock('@/components/AiTrialSplash', () => ({ AiTrialSplash: () => null }));
vi.mock('@/components/AlertStatusBadge', () => ({ AlertStatusBadge: () => <span>ALERT-BADGE</span> }));
vi.mock('@/components/AccountMenu', () => ({ AccountMenu: () => <span>AVATAR</span> }));
vi.mock('@/components/TickerQuickSearch', () => ({ TickerQuickSearch: () => <input aria-label="Search a ticker" /> }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => <span>VIEW-SWITCH</span> }));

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
      <p>release notes</p>
    </AppShellClient>,
  );

describe('a public page for someone with no account (row 487)', () => {
  it('has a plain header: the logo, Create account and Sign in', () => {
    shell(true);
    const header = screen.getByRole('banner');
    const links = within(header).getAllByRole('link').map((link) => [link.getAttribute('aria-label') ?? link.textContent?.trim(), link.getAttribute('href')]);
    expect(links).toEqual([
      ['Lyra home', '/'],
      ['Create account', '/auth/signup'],
      ['Sign in', '/auth/login'],
    ]);
    expect(within(header).queryByRole('textbox')).toBeNull();
    expect(within(header).queryByRole('button')).toBeNull();
  });

  it('draws none of the app around the page', () => {
    shell(true);
    expect(screen.queryByRole('navigation', { name: 'Sections' })).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Primary' })).toBeNull();
    expect(screen.queryByLabelText('Search a ticker')).toBeNull();
    expect(screen.queryByText('VIEW-SWITCH')).toBeNull();
    expect(screen.queryByText('ALERT-BADGE')).toBeNull();
    expect(screen.queryByText('AVATAR')).toBeNull();
    expect(screen.getByRole('main').textContent).toContain('release notes');
    expect(screen.getByRole('link', { name: 'Skip to content' }).getAttribute('href')).toBe('#main');
  });

  it('keeps the whole app for a signed-in reader', () => {
    shell(false);
    // Role queries over the full shell trip a jsdom style bug, so these read the DOM directly.
    expect(document.querySelector('nav[aria-label="Primary"]')).not.toBeNull();
    expect(document.querySelector('input[aria-label="Search a ticker"]')).not.toBeNull();
    expect(screen.getByText('AVATAR')).toBeTruthy();
    expect(Array.from(document.querySelectorAll('a')).some((link) => link.textContent?.trim() === 'Create account')).toBe(false);
  });
});
