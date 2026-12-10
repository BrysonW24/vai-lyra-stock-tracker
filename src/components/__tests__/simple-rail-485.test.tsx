// @vitest-environment jsdom
/**
 * Row 485: the Simple left rail pins Watchlist and Radar, the two pages a new reader comes back
 * to, in place of Gov Awards and Small Caps. Those two stay reachable from the Explore menu.
 */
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
vi.mock('@/components/AiTrialSplash', () => ({ AiTrialSplash: () => null }));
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

describe('the Simple rail (row 485)', () => {
  it('pins Watchlist and Radar, not Gov Awards or Small Caps', () => {
    shell('simple');
    expect(rail()).toContain('/watchlist');
    expect(rail()).toContain('/radar');
    expect(rail()).not.toContain('/awards');
    expect(rail()).not.toContain('/small-caps');
    const labels = Array.from(document.querySelectorAll('aside nav a'), (el) => el.textContent?.trim());
    expect(labels).toEqual(expect.arrayContaining(['Watchlist', 'Signal Radar']));
  });

  it('keeps Gov Awards and Small Caps one menu away', () => {
    shell('simple');
    const explore = Array.from(document.querySelectorAll('button')).find((b) => /Explore/.test(b.textContent ?? ''));
    expect(explore).toBeTruthy();
    fireEvent.click(explore!);
    const more = Array.from(document.querySelectorAll('[role="dialog"] button')).find((b) => /^More tools/.test(b.textContent ?? ''));
    fireEvent.click(more!);
    expect(document.querySelector('a[href="/awards"]')).not.toBeNull();
    expect(document.querySelector('a[href="/small-caps"]')).not.toBeNull();
  });

  it('leaves the Full rail alone', () => {
    shell('full');
    expect(rail()).not.toEqual(['/', '/portfolio', '/intelligence', '/watchlist', '/radar', '/themes']);
  });
});
