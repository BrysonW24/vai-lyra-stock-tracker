// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellClient } from '@/components/AppShellClient';
import { OPEN_LAUNCHER_EVENT } from '@/lib/launcher-events';
import type { DashboardData } from '@/types/scanner';
import { ShortNavToggle } from '@/components/simple/ShortNavToggle';
import { parseShortNav, SHORT_NAV_COOKIE, type ViewMode } from '@/lib/view-mode';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/DemoConversionCta', () => ({ DemoConversionCta: () => null }));
vi.mock('@/components/AlertStatusBadge', () => ({ AlertStatusBadge: () => null }));
vi.mock('@/components/AccountMenu', () => ({ AccountMenu: () => null }));
vi.mock('@/components/TickerQuickSearch', () => ({ TickerQuickSearch: () => null }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));

const data = {
  generatedFrom: 'supabase',
  latestRun: { finishedAt: null, status: 'success', timeframe: '1h' },
} as unknown as DashboardData;

beforeEach(() => {
  // jsdom has no layout, so the bar cannot scroll its current tab into view.
  Element.prototype.scrollIntoView = vi.fn();
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  });
});
afterEach(cleanup);

function shell(viewMode: ViewMode, shortNav = false) {
  render(
    <AppShellClient data={data} viewMode={viewMode} shortNav={shortNav}>
      <p>page</p>
    </AppShellClient>,
  );
  // Queried by selector: role queries compute styles, which this jsdom cannot do for the shell.
  return document.querySelector<HTMLElement>('nav[aria-label="Primary"]')!;
}

const names = (bar: HTMLElement) => Array.from(bar.querySelectorAll('a, button'), (el) => el.textContent);

const rail = () => Array.from(document.querySelectorAll('aside nav a'), (el) => el.getAttribute('href'));

describe('the navigation a reader gets', () => {
  it('keeps the six daily destinations in order on the desktop header and the phone bar', () => {
    expect(names(shell('simple'))).toEqual(['Home', 'Watchlist', 'Portfolio', 'Updates', 'Ask', 'Explore']);
    const header = document.querySelector<HTMLElement>('header nav[aria-label="Sections"]')!;
    expect(names(header)).toEqual(['Home', 'Watchlist', 'Portfolio', 'Updates', 'Ask', 'Explore']);
    expect(rail()).toEqual([]);
    const opened = vi.fn();
    window.addEventListener(OPEN_LAUNCHER_EVENT, opened);
    fireEvent.click(header.querySelector('button[aria-label="Ask Lyra"]')!);
    expect(opened).toHaveBeenCalledTimes(1);
    window.removeEventListener(OPEN_LAUNCHER_EVENT, opened);
  });

  it('is off unless the stored value says on', () => {
    expect([undefined, null, '', '0', 'true'].map(parseShortNav)).toEqual([false, false, false, false, false]);
    expect(parseShortNav('1')).toBe(true);
  });

  it('offers the short bar once turned on', () => {
    expect(names(shell('simple', true))).toEqual(['Today', 'Portfolio', 'Watchlist', 'Ask', 'Research']);
    expect(rail()).toEqual(['/', '/portfolio', '/watchlist']);
  });

  it('keeps every other page one tap away under Research', () => {
    const bar = shell('simple', true);
    fireEvent.click(Array.from(bar.querySelectorAll('button')).find((b) => b.textContent === 'Research')!);
    const drawer = document.querySelector('[role="dialog"][aria-label="Research"]')!;
    for (const href of ['/intelligence', '/awards', '/small-caps', '/themes', '/updates', '/track-record']) {
      expect(drawer.querySelector(`a[href="${href}"]`)).not.toBeNull();
    }
  });

  it('opens Ask beside the page from the desktop rail, and as a page from the phone bar', () => {
    const bar = shell('simple', true);
    expect(bar.querySelector('a[aria-label="Ask Lyra"]')!.getAttribute('href')).toBe('/ask');
    const opened = vi.fn();
    window.addEventListener(OPEN_LAUNCHER_EVENT, opened);
    const asks = document.querySelectorAll('button[aria-label="Ask Lyra"]');
    expect(asks).toHaveLength(1);
    asks.forEach((ask) => fireEvent.click(ask));
    expect(opened).toHaveBeenCalledTimes(1);
    window.removeEventListener(OPEN_LAUNCHER_EVENT, opened);
  });

  it('leaves Full view alone even when turned on', () => {
    expect(names(shell('full', true))).toEqual(['Home', 'Watchlist', 'Portfolio', 'Updates', 'Ask', 'Explore']);
  });
});

describe('the Short navigation setting', () => {
  // Now the Short menu switch on Account > Appearance (account-appearance.html, 17 Dec); same cookie.
  it('starts off and stores the choice where the server can read it', () => {
    render(<ShortNavToggle on={false} />);
    const box = document.querySelector<HTMLButtonElement>('button[role="switch"]')!;
    expect(box.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(box);
    expect(document.cookie).toContain(`${SHORT_NAV_COOKIE}=1`);
    fireEvent.click(box);
    expect(document.cookie).toContain(`${SHORT_NAV_COOKIE}=0`);
  });
});
