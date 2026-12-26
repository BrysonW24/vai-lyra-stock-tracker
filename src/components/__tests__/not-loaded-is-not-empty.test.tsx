// @vitest-environment jsdom
/**
 * When the live read failed, a screen about the reader's own names says it could not be loaded and offers Try again.
 * What the screen would have drawn from no rows ("No holdings yet.") is never shown. A read that worked is left alone,
 * so an account that really holds nothing is still told so.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardData } from '@/types/scanner';

const at = vi.hoisted(() => ({ path: '/portfolio' }));
vi.mock('next/navigation', () => ({ usePathname: () => at.path, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true, createSupabaseBrowserClient: () => null }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/DemoConversionCta', () => ({ DemoConversionCta: () => null }));
vi.mock('@/components/AlertStatusBadge', () => ({ AlertStatusBadge: () => null, OPEN_ACCOUNT_MENU_EVENT: 'lyra:account-menu-open' }));
vi.mock('@/components/TickerQuickSearch', () => ({ TickerQuickSearch: () => null }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));

import { AppShellClient } from '@/components/AppShellClient';
import { demoDashboardData } from '@/lib/demo-data';

const EMPTY = 'Nothing here yet.';
const read = (extra: Partial<DashboardData>): DashboardData => ({ ...demoDashboardData, generatedFrom: 'supabase', mode: 'supabase', signals: [], alerts: [], tickers: [], portfolio: [], watchlist: [], ...extra });
const main = () => (document.getElementById('main')?.textContent ?? '').replace(/\u00a0/g, ' ');

beforeEach(() => {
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

describe.each(['/portfolio', '/watchlist', '/tickers/NVDA', '/tickers/NVDA/more', '/wire', '/trades'])('%s', (path) => {
  it('says a failed read could not be loaded, with Try again, and never that there is nothing', () => {
    at.path = path;
    render(<AppShellClient data={read({ unavailable: true })}><p>{EMPTY}</p></AppShellClient>);
    expect(main()).toContain('could not load your book and the latest scan');
    expect(main()).toContain('Nothing has been lost or changed');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(main()).not.toContain(EMPTY);
  });

  it('leaves a read that worked and found nothing to the page itself', () => {
    at.path = path;
    render(<AppShellClient data={read({})}><p>{EMPTY}</p></AppShellClient>);
    expect(main()).toContain(EMPTY);
    expect(main()).not.toContain('could not load');
  });
});
