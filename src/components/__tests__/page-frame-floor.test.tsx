// @vitest-environment jsdom
/**
 * The frame around every page keeps the floor, signed in and in Solo: the rail, the header's status
 * pill, the error strip, both footers and the account menu draw nothing under 12px, and every row
 * and chip in the menu is 44px on a phone and with touch and at least 28px with a mouse. Sizes
 * only: the alert choices, snoozes and sign-out work as before.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardData } from '@/types/scanner';

let configured = true;
let client: { auth: { getSession: () => Promise<{ data: { session: { user: { id: string } } | null } }> } } | null = null;

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => configured, createSupabaseBrowserClient: () => client }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/DemoConversionCta', () => ({ DemoConversionCta: () => null }));
vi.mock('@/components/AlertStatusBadge', () => ({ AlertStatusBadge: () => null, OPEN_ACCOUNT_MENU_EVENT: 'lyra:account-menu-open' }));
vi.mock('@/components/TickerQuickSearch', () => ({ TickerQuickSearch: () => null }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));

import { AppShellClient } from '@/components/AppShellClient';
import { AccountMenu } from '@/components/AccountMenu';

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
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const UNDER_FLOOR = /\btext-\[(8|9|10|11)(\.5)?px\]|\btext-2xs\b/;
const under = (root: ParentNode | null) =>
  Array.from(root?.querySelectorAll<HTMLElement>('[class]') ?? [])
    .filter((el) => UNDER_FLOOR.test(String(el.getAttribute('class'))))
    .map((el) => el.textContent?.trim() || el.tagName);
const frame = () => ['header', 'aside', 'footer'].flatMap((tag) => Array.from(document.querySelectorAll(tag)).flatMap(under));

const BASE_44 = /(^|\s)(min-h-11|h-11)(\s|$)/;
const LAPTOP_UNDER_28 = /(^|\s)(sm|md|lg|xl):(min-h|h)-(0|[1-6])(\s|$)/;
const shortControls = (root: ParentNode | null) =>
  Array.from(root?.querySelectorAll<HTMLElement>('button, a[href]') ?? [])
    .filter((el) => {
      const c = String(el.getAttribute('class'));
      return !BASE_44.test(c) || LAPTOP_UNDER_28.test(c);
    })
    .map((el) => el.textContent?.trim());

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const live = (extra: Partial<DashboardData> = {}) =>
  ({ generatedFrom: 'supabase', latestRun: { finishedAt: minutesAgo(5), status: 'success', timeframe: '1h' }, ...extra }) as unknown as DashboardData;
const demo = { generatedFrom: 'demo', latestRun: { finishedAt: null, status: 'success', timeframe: '1h' } } as unknown as DashboardData;

describe('the page frame', () => {
  it('signed in: the rail, the scan pill and the footer are 12px or more', () => {
    render(
      <AppShellClient data={live()} viewMode="full">
        <p>page</p>
      </AppShellClient>,
    );
    expect(frame()).toEqual([]);
    const labels = Array.from(document.querySelectorAll('[data-rail-label]'));
    expect(labels.map((l) => l.textContent)).toEqual(expect.arrayContaining(['Home', 'Explore']));
    for (const label of labels) expect(label.className.split(' ')).toContain('text-xs');
    const pill = document.querySelector<HTMLElement>('header [title^="Alert scan finished"]')!;
    expect(pill.className.split(' ')).toContain('text-xs');
  });

  it('signed in with live data down: the Unavailable pill and the strip below the bar are 12px or more', () => {
    render(
      <AppShellClient data={live({ unavailable: true } as Partial<DashboardData>)} viewMode="full">
        <p>page</p>
      </AppShellClient>,
    );
    expect(frame()).toEqual([]);
    expect(screen.getByText('Unavailable').className.split(' ')).toContain('text-xs');
    const strip = screen.getByText(/Live data is unavailable right now/).closest('div.border-b')!;
    expect(strip.className.split(' ')).toContain('text-xs');
  });

  it('a failed or stale scan pill is 12px or more', () => {
    render(
      <AppShellClient data={live({ latestRun: { finishedAt: minutesAgo(600), status: 'failed', timeframe: '1h' } } as Partial<DashboardData>)} viewMode="full">
        <p>page</p>
      </AppShellClient>,
    );
    expect(frame()).toEqual([]);
    expect(document.querySelector('header [title^="Last scan failed"]')!.className.split(' ')).toContain('text-xs');
  });

  it('in Solo on sample data: no scan pill, and the rail and footer are 12px or more', () => {
    configured = false;
    render(
      <AppShellClient data={demo} viewMode="full">
        <p>page</p>
      </AppShellClient>,
    );
    expect(document.querySelector('header [title^="Demo data"]')).toBeNull();
    expect(document.querySelectorAll('[data-rail-label]').length).toBeGreaterThan(0);
    expect(frame()).toEqual([]);
  });

  it('signed out: the footer is 12px or more', () => {
    render(
      <AppShellClient data={demo} viewMode="full" signedOut>
        <p>page</p>
      </AppShellClient>,
    );
    expect(document.querySelectorAll('footer').length).toBe(1);
    expect(frame()).toEqual([]);
  });
});

describe('the account menu', () => {
  it('signed in: 12px or more, and every row, alert choice and snooze chip 44px on touch and 28px with a mouse', async () => {
    client = { auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) } };
    render(<AccountMenu />);
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(await screen.findByText('Signed in')).toBeTruthy();
    const menu = screen.getByRole('menu');
    expect(screen.getByText('Alerts').className.split(' ')).toContain('text-xs');
    fireEvent.click(screen.getByRole('button', { name: 'Mute 15m' }));
    expect(screen.getByRole('button', { name: 'Unmute' })).toBeTruthy();
    expect(under(menu)).toEqual([]);
    expect(shortControls(menu)).toEqual([]);
    for (const name of ['Mute 1h', 'Unmute']) {
      expect(screen.getByRole('button', { name }).className.split(' ')).toEqual(
        expect.arrayContaining(['min-h-11', 'md:min-h-7', 'md:[@media(pointer:coarse)]:min-h-11', 'text-xs']),
      );
    }
  });

  it('in Solo: 12px or more, and every row 44px on touch and 28px with a mouse', () => {
    configured = false;
    render(<AccountMenu />);
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(screen.getByText('Solo · this device').className.split(' ')).toContain('text-xs');
    const menu = screen.getByRole('menu');
    expect(screen.queryByText('Alerts')).toBeNull();
    expect(under(menu)).toEqual([]);
    expect(shortControls(menu)).toEqual([]);
  });
});
