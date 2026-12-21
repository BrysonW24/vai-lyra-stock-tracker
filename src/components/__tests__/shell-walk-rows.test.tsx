// @vitest-environment jsdom
/**
 * Lyra-walk, 20 Dec, the shell rows: the guest strip's Create account made a second gradient on pages
 * with their own primary, so it is quiet on every page (as it already was on the ticker page); and the
 * Explore tab was lit on every /account page, so it lights only on a page its menu lists.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellClient } from '@/components/AppShellClient';
import { DemoConversionCta } from '@/components/DemoConversionCta';
import type { DashboardData } from '@/types/scanner';

let pathname = '/radar';
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/AlertStatusBadge', () => ({ AlertStatusBadge: () => null }));
vi.mock('@/components/AccountMenu', () => ({ AccountMenu: () => null }));
vi.mock('@/components/TickerQuickSearch', () => ({ TickerQuickSearch: () => null }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));

const data = { generatedFrom: 'supabase', latestRun: { finishedAt: null, status: 'success', timeframe: '1h' } } as unknown as DashboardData;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  window.sessionStorage.clear();
  document.cookie = 'lyra_explore=1; path=/';
});
afterEach(() => {
  cleanup();
  document.cookie = 'lyra_explore=; path=/; max-age=0';
  window.sessionStorage.clear();
});

describe('the guest strip', () => {
  for (const path of ['/radar', '/account/profile', '/small-caps/POWL', '/tickers/NVDA']) {
    it(`keeps its button quiet on ${path}, so the page's own primary is the one gradient`, async () => {
      pathname = path;
      render(<DemoConversionCta />);
      const button = await screen.findByRole('link', { name: 'Set up' });
      expect(button.className).toContain('border-line-strong bg-panel');
      expect(button.className).not.toContain('brand-gradient');
    });
  }
});

describe('the Explore tab', () => {
  const exploreTab = () => {
    render(
      <AppShellClient data={data} viewMode="simple">
        <p>page</p>
      </AppShellClient>,
    );
    const bar = document.querySelector<HTMLElement>('nav[aria-label="Primary"]')!;
    return Array.from(bar.querySelectorAll('button')).find((b) => b.textContent === 'Explore')!;
  };
  const lit = (tab: HTMLElement) => tab.className.includes('text-blue-info');

  it('is lit on a page its menu lists, and on that page\'s own pages', () => {
    for (const path of ['/radar', '/themes/power-grid', '/education']) {
      pathname = path;
      expect(lit(exploreTab()), path).toBe(true);
      cleanup();
    }
  });

  it('is not lit on Account and its pages, settings or a ticker, which are reached another way', () => {
    for (const path of ['/account', '/account/profile', '/account/notifications', '/settings', '/tickers/NVDA']) {
      pathname = path;
      expect(lit(exploreTab()), path).toBe(false);
      cleanup();
    }
  });

  it('gives way to a tab on the bar', () => {
    pathname = '/watchlist';
    expect(lit(exploreTab())).toBe(false);
  });
});
