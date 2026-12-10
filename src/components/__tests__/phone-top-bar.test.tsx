// @vitest-environment jsdom
/**
 * The top bar on a phone (audit V4-011, V4-012, V4-016; board row 465). Renders the real shell,
 * badge, search box and account menu and reads the rendered nodes.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountMenu } from '@/components/AccountMenu';
import { AlertStatusBadge } from '@/components/AlertStatusBadge';
import { AppShellClient } from '@/components/AppShellClient';
import { DemoConversionCta } from '@/components/DemoConversionCta';
import { TickerQuickSearch } from '@/components/TickerQuickSearch';
import { saveAlertPrefsOnDevice } from '@/lib/alert-prefs';
import type { DashboardData } from '@/types/scanner';

let configured = true;
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
/** The browser client; null for most tests. The alert pill waits on its session read before it names a mode. */
let client: { auth: { getSession: () => Promise<{ data: { session: null } }> } } | null = null;
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => configured, createSupabaseBrowserClient: () => client }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/AiTrialSplash', () => ({ AiTrialSplash: () => null }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));

const data = { generatedFrom: 'supabase', latestRun: { finishedAt: null, status: 'success', timeframe: '1h' } } as unknown as DashboardData;

/** A viewport `width` px wide, as far as the `(max-width: Npx)` queries the bar asks are concerned. */
function viewport(width: number) {
  window.matchMedia = ((query: string) => ({
    matches: width <= Number(/max-width: (\d+)px/.exec(query)?.[1] ?? 0),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  configured = true;
  client = null;
  Element.prototype.scrollIntoView = vi.fn();
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true })));
  viewport(375);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = 'lyra_demo=; path=/; max-age=0';
});

const byLabel = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;

describe('the top bar on a phone', () => {
  it('gives the search box room: What\'s new leaves the bar, and the logo and avatar are 44px', () => {
    render(
      <AppShellClient data={data} viewMode="simple" shortNav={false}>
        <p>page</p>
      </AppShellClient>,
    );
    // Shown from 640px up only; on a phone the account menu carries it.
    expect(byLabel("What's new").className).toMatch(/(^| )hidden( |$)/);
    expect(byLabel("What's new").className).toContain('sm:grid');
    const logo = [...document.querySelectorAll<HTMLElement>('[aria-label="Lyra home"]')].find((el) => el.className.includes('md:hidden'))!;
    expect(logo.className).toContain('min-w-11');
    expect(logo.className).toContain('min-h-11');
    expect(byLabel('Account menu').className).toMatch(/(^| )h-11 w-11( |$)/);
  });

  it('"Guided setup" is now "Change my setup" and opens the replay address, not a dead link', () => {
    render(
      <AppShellClient data={data} viewMode="simple" shortNav={false}>
        <p>page</p>
      </AppShellClient>,
    );
    expect(document.querySelector('[aria-label="Guided setup"]')).toBeNull();
    expect(byLabel('Change my setup').getAttribute('href')).toBe('/onboarding?replay=1');
  });

  it('the search hint fits the box at each width and keeps its example from 640px up', () => {
    for (const [width, hint] of [[320, 'Search'], [375, 'Search ticker'], [414, 'Search ticker'], [1280, 'Search a ticker - e.g. NVDA']] as const) {
      viewport(width);
      const { unmount } = render(<TickerQuickSearch />);
      expect(screen.getByLabelText('Search a ticker').getAttribute('placeholder'), `at ${width}px`).toBe(hint);
      unmount();
    }
  });
});

describe('the unseen-release dot on a phone', () => {
  it('moves to the account button, since the megaphone is hidden there', async () => {
    window.localStorage.setItem('lyra.seenVersion', '0.0.1');
    render(
      <AppShellClient data={data} viewMode="simple" shortNav={false}>
        <p>page</p>
      </AppShellClient>,
    );
    const dot = await screen.findByTestId('unseen-release-dot');
    expect(byLabel('Account menu').contains(dot)).toBe(true);
    // Phone only: from 640px the megaphone carries its own dot.
    expect(dot.className).toContain('sm:hidden');
    fireEvent.click(byLabel('Account menu'));
    expect(screen.getByRole('menuitem', { name: /What's new/ }).querySelector('[data-testid="unseen-release-row-dot"]')).toBeTruthy();
  });

  it('shows no dot once this version has been seen', () => {
    render(<AccountMenu />);
    expect(screen.queryByTestId('unseen-release-dot')).toBeNull();
  });
});

describe('the alert pill', () => {
  // Signed out on an account build: the pill settles on this device's own mode.
  const signedOut = { auth: { getSession: async () => ({ data: { session: null } }) } };

  it('says "Alerts off" in neutral grey, with no red, when alerts are muted', async () => {
    client = signedOut;
    saveAlertPrefsOnDevice({ mode: 'muted' });
    render(<AlertStatusBadge />);
    const pill = await screen.findByRole('button', { name: 'Alerts off' });
    expect(pill.className).toContain('text-ink-2');
    expect(pill.className).not.toMatch(/#f0758a|#7a2630|#260f12/);
    expect(pill.innerHTML).not.toContain('rgb(240, 117, 138)');
    expect(pill.getAttribute('title')).toBe('Alerts off - tap to turn them on');
    expect(pill.className).toContain('max-sm:min-h-11');
    expect(screen.queryByText('Muted')).toBeNull();
  });

  it('still shows a live mode in its own colour', async () => {
    client = signedOut;
    saveAlertPrefsOnDevice({ mode: 'live' });
    render(<AlertStatusBadge />);
    expect((await screen.findByRole('button', { name: 'Live' })).className).toContain('#43d18b');
  });

  it('is a 44px target on a phone while the account is still being read', () => {
    render(<AlertStatusBadge />);
    expect(screen.getByRole('button', { name: 'Alerts' }).className).toContain('max-sm:min-h-11');
  });
});

describe('the account menu', () => {
  it('carries "Change my setup" in words, as a 44px row', () => {
    render(<AccountMenu />);
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    const item = screen.getByRole('menuitem', { name: 'Change my setup' });
    expect(item.getAttribute('href')).toBe('/onboarding?replay=1');
    expect(item.className).toContain('min-h-11');
    expect(screen.getByRole('menuitem', { name: /What's new/ }).className).toContain('max-sm:min-h-11');
  });
});

describe('the sign-up nudge while looking around', () => {
  it('uses the welcome screen\'s words and 44px links', async () => {
    document.cookie = 'lyra_demo=1; path=/';
    render(<DemoConversionCta />);
    expect(await screen.findByText('You are looking around.')).toBeTruthy();
    expect(screen.queryByText(/Demo tour/)).toBeNull();
    for (const name of ['Sign in', /Create account/]) expect(screen.getByRole('link', { name }).className).toContain('max-sm:min-h-11');
  });
});
