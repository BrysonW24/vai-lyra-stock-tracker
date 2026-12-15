// @vitest-environment jsdom
/** Simple uses the six daily destinations on desktop. Research stays reachable through Explore. */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellClient } from '@/components/AppShellClient';
import type { DashboardData } from '@/types/scanner';
import { type ViewMode } from '@/lib/view-mode';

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


const rail = () => Array.from(document.querySelectorAll('aside nav a'), (el) => el.getAttribute('href'));

describe('desktop navigation', () => {
  it('keeps Watchlist in the header and lists Radar in Explore', () => {
    shell('simple');
    const nav = document.querySelector<HTMLElement>('header nav[aria-label="Sections"]')!;
    expect(nav.querySelector('a[href="/watchlist"]')?.textContent).toBe('Watchlist');
    expect(nav.querySelector('a[href="/awards"]')).toBeNull();
    expect(nav.querySelector('a[href="/small-caps"]')).toBeNull();
    fireEvent.click(nav.querySelector('button[aria-expanded]')!);
    expect(document.querySelector('[role="dialog"] a[href="/radar"]')).not.toBeNull();
  });

  it('keeps Gov Awards and Small Caps one menu away', () => {
    shell('simple');
    const explore = Array.from(document.querySelectorAll('button')).find((b) => /Explore/.test(b.textContent ?? ''));
    expect(explore).toBeTruthy();
    fireEvent.click(explore!);
    expect(document.querySelector('a[href="/awards"]')).not.toBeNull();
    expect(document.querySelector('a[href="/small-caps"]')).not.toBeNull();
  });

  it('leaves the Full rail alone', () => {
    shell('full');
    expect(rail().length).toBeGreaterThan(0);
    expect(rail()).not.toEqual(['/', '/portfolio', '/intelligence', '/watchlist', '/radar', '/themes']);
  });
});
