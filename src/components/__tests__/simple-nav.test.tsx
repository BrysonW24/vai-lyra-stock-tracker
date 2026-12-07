// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellClient } from '@/components/AppShellClient';
import { OPEN_LAUNCHER_EVENT } from '@/lib/launcher-events';
import type { DashboardData } from '@/types/scanner';
import type { ViewMode } from '@/lib/view-mode';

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

function shell(viewMode: ViewMode) {
  render(
    <AppShellClient data={data} viewMode={viewMode}>
      <p>page</p>
    </AppShellClient>,
  );
  // Queried by selector: role queries compute styles, which this jsdom cannot do for the shell.
  return document.querySelector<HTMLElement>('nav[aria-label="Primary"]')!;
}

const names = (bar: HTMLElement) => Array.from(bar.querySelectorAll('a, button'), (el) => el.textContent);

describe('the navigation a reader gets', () => {
  it('offers a short bar in Simple view', () => {
    expect(names(shell('simple'))).toEqual(['Today', 'Portfolio', 'Watchlist', 'Ask', 'Research']);
  });

  it('keeps every other page one tap away under Research', () => {
    const bar = shell('simple');
    fireEvent.click(Array.from(bar.querySelectorAll('button')).find((b) => b.textContent === 'Research')!);
    const drawer = document.querySelector('[role="dialog"][aria-label="Research"]')!;
    for (const href of ['/intelligence', '/awards', '/small-caps', '/themes', '/updates', '/track-record']) {
      expect(drawer.querySelector(`a[href="${href}"]`)).not.toBeNull();
    }
  });

  it('opens the chat from Ask on the desktop rail as well as the phone bar', () => {
    shell('simple');
    const opened = vi.fn();
    window.addEventListener(OPEN_LAUNCHER_EVENT, opened);
    const asks = document.querySelectorAll('button[aria-label="Ask Lyra"]');
    expect(asks).toHaveLength(2);
    asks.forEach((ask) => fireEvent.click(ask));
    expect(opened).toHaveBeenCalledTimes(2);
    window.removeEventListener(OPEN_LAUNCHER_EVENT, opened);
  });

  it('leaves Full view as it was', () => {
    expect(names(shell('full'))).toEqual(['Home', 'Watchlist', 'Portfolio', 'Updates', 'Ask', 'Explore']);
    expect(document.querySelectorAll('button[aria-label="Ask Lyra"]')).toHaveLength(1);
  });
});
