// @vitest-environment jsdom
/**
 * A phone has no room for the header's Live / Stale mark, so the frame says the same thing in words
 * under 640px: how old the scan behind the page is and when it finished. Nothing is said while the
 * scan is fresh, on sample data, or while the data could not be read at all (that has its own strip).
 */
import { cleanup, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ usePathname: () => '/watchlist', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true, createSupabaseBrowserClient: () => null }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/DemoConversionCta', () => ({ DemoConversionCta: () => null }));
vi.mock('@/components/AlertStatusBadge', () => ({ AlertStatusBadge: () => null, OPEN_ACCOUNT_MENU_EVENT: 'lyra:account-menu-open' }));
vi.mock('@/components/TickerQuickSearch', () => ({ TickerQuickSearch: () => null }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));

import { AppShellClient } from '@/components/AppShellClient';
import { ScanAgeStrip } from '@/components/ScanAgeStrip';
import { scanAge } from '@/lib/scan-freshness';

/** The kit keeps a line's last words together with a no-break space; a reader sees a plain space. */
const words = (el: Element) => (el.textContent ?? '').replace(/\u00a0/g, ' ');

// One fixed instant for every case, so the file reads the same on any day and in any zone.
const NOW = Date.parse('2026-12-24T09:00:00Z');
const before = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the age of the scan, in words', () => {
  it('says nothing for a scan inside two hours', () => {
    expect(scanAge({ status: 'success', finishedAt: before(0.2) }, NOW)).toBeNull();
    expect(scanAge({ status: 'success', finishedAt: before(2) }, NOW)).toBeNull();
  });

  it('rounds the age down, in hours and then in days', () => {
    expect(scanAge({ status: 'success', finishedAt: before(2.1) }, NOW)).toEqual({ kind: 'old', at: before(2.1), age: '2 hours' });
    expect(scanAge({ status: 'success', finishedAt: before(23.9) }, NOW)).toEqual({ kind: 'old', at: before(23.9), age: '23 hours' });
    expect(scanAge({ status: 'success', finishedAt: before(24) }, NOW)).toEqual({ kind: 'old', at: before(24), age: '1 day' });
    expect(scanAge({ status: 'success', finishedAt: before(71) }, NOW)).toEqual({ kind: 'old', at: before(71), age: '2 days' });
  });

  it('tells a failed scan, a skipped one and no scan at all apart', () => {
    expect(scanAge({ status: 'failed', finishedAt: before(0.1) }, NOW)).toEqual({ kind: 'failed', at: before(0.1) });
    expect(scanAge({ status: 'failed', finishedAt: '' }, NOW)).toEqual({ kind: 'failed', at: null });
    expect(scanAge({ status: 'skipped', finishedAt: before(0.1) }, NOW)).toEqual({ kind: 'skipped' });
    // The shape the loader gives when there is no run on record: skipped, with no time.
    expect(scanAge({ status: 'skipped', finishedAt: '' }, NOW)).toEqual({ kind: 'none' });
  });

  it('prints no age for a finish time ahead of the clock', () => {
    expect(scanAge({ status: 'success', finishedAt: before(-3) }, NOW)).toEqual({ kind: 'none' });
  });
});

describe('the strip', () => {
  it('names how long ago the scan finished and carries the moment itself', () => {
    render(<ScanAgeStrip run={{ status: 'success', finishedAt: before(6.5) }} />);
    const strip = screen.getByTestId('scan-age');
    expect(words(strip)).toContain('The last scan finished 6 hours ago.');
    expect(words(strip)).toContain('Scores and setups are from');
    expect(strip.querySelector('time')?.getAttribute('datetime')).toBe(before(6.5));
  });

  it('says a scan that stopped early did not finish, and that scores may be older', () => {
    render(<ScanAgeStrip run={{ status: 'failed', finishedAt: before(0.5) }} />);
    const strip = screen.getByTestId('scan-age');
    expect(words(strip)).toContain('The last scan did not finish.');
    expect(words(strip)).toContain('It stopped at');
    expect(words(strip)).toContain('Scores may be from an earlier scan.');
    expect(strip.querySelector('time')?.getAttribute('datetime')).toBe(before(0.5));
  });

  it('draws nothing while the scan is fresh', () => {
    const { container } = render(<ScanAgeStrip run={{ status: 'success', finishedAt: before(0.4) }} />);
    expect(container.firstChild).toBeNull();
  });

  it('is for widths under 640px only, where the header mark is not drawn', () => {
    render(<ScanAgeStrip run={{ status: 'success', finishedAt: before(30) }} />);
    expect(screen.getByTestId('scan-age').className.split(/\s+/)).toContain('sm:hidden');
  });
});

// A phone's page jumped down by the strip's height once the browser took over: it was never in the first HTML.
describe('the strip in the first HTML', () => {
  const old = { status: 'success', finishedAt: before(6.5) };

  it('is there from the server\'s answer, so nothing under it moves when the browser takes over', () => {
    const html = renderToString(<ScanAgeStrip run={old} start={scanAge(old, NOW)} />);
    expect(html).toContain('data-testid="scan-age"');
    expect(html.replace(/\u00a0/g, ' ')).toContain('The last scan finished 6 hours');
  });

  it('is there through the frame, and is not there while the scan is fresh', () => {
    const fresh = { status: 'success', finishedAt: before(0.4) };
    const frame = (run: typeof old) => renderToString(<AppShellClient data={page({ latestRun: { ...run, timeframe: '1h' } as DashboardData['latestRun'] })} scanAgeAtStart={scanAge(run, NOW)}>x</AppShellClient>);
    expect(frame(old)).toContain('data-testid="scan-age"');
    expect(frame(fresh)).not.toContain('data-testid="scan-age"');
  });
});

// What Production serves: mode 'supabase', never 'demo'; a visitor's portfolio and watchlist are empty.
const page = (extra: Partial<DashboardData> = {}) =>
  ({
    generatedFrom: 'supabase',
    mode: 'supabase',
    latestRun: { finishedAt: before(5), status: 'success', timeframe: '1h' },
    signals: [],
    alerts: [],
    tickers: [],
    portfolio: [],
    watchlist: [],
    ...extra,
  }) as unknown as DashboardData;
const shell = (data: DashboardData, signedOut = false) =>
  render(
    <AppShellClient data={data} viewMode="full" signedOut={signedOut}>
      <p>page</p>
    </AppShellClient>,
  );

describe('in the frame around every page', () => {
  it('a five-hour-old scan is said above the page', () => {
    shell(page());
    expect(words(screen.getByTestId('scan-age'))).toContain('The last scan finished 5 hours ago.');
  });

  it('a fresh scan adds no strip', () => {
    shell(page({ latestRun: { finishedAt: before(0.3), status: 'success', timeframe: '1h' } as DashboardData['latestRun'] }));
    expect(screen.queryByTestId('scan-age')).toBeNull();
  });

  it('data that could not be read keeps its own strip and gets no second one', () => {
    shell(page({ unavailable: true, latestRun: { finishedAt: '', status: 'failed', timeframe: '1h' } as DashboardData['latestRun'] }));
    expect(screen.queryByTestId('scan-age')).toBeNull();
    // The kit keeps a line's last words together with a no-break space.
    expect(document.body.textContent?.replace(/\u00a0/g, ' ')).toContain('Live data is unavailable right now.');
  });

  it('sample data says nothing about a scan', () => {
    shell(page({ generatedFrom: 'demo', latestRun: { finishedAt: before(400), status: 'success', timeframe: '1h' } as DashboardData['latestRun'] }));
    expect(screen.queryByTestId('scan-age')).toBeNull();
  });
});
