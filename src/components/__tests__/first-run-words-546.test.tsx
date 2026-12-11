// @vitest-environment jsdom
/** Row 546: the Trade Log gloss covers sells too; the investors intro does not promise small-cap signal it may not have. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/AiTrialSplash', () => ({ AiTrialSplash: () => null }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/investors/InvestorRadar', () => ({ InvestorRadar: () => null }));
vi.mock('@/lib/investor-filings', () => ({ getInvestorsLive: async () => [] }));
vi.mock('@/lib/data', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  return { getDashboardData: async () => demoDashboardData };
});

import { AppShellClient } from '@/components/AppShellClient';
import InvestorsPage from '@/app/investors/page';
import type { DashboardData } from '@/types/scanner';

const data = { generatedFrom: 'sample', latestRun: { finishedAt: null, status: 'success', timeframe: '1h' } } as unknown as DashboardData;

beforeEach(() => {
  const store = new Map<string, string>();
  Element.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.checkVisibility = () => true;
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('row 546', () => {
  it('the Trade Log gloss covers sells too', () => {
    render(<AppShellClient data={data} viewMode="simple" shortNav={false}><p>page</p></AppShellClient>);
    fireEvent.click(document.querySelector<HTMLElement>('button[aria-haspopup="dialog"][aria-expanded]')!);
    expect(screen.queryAllByText('Every buy you have logged through Lyra')).toHaveLength(0);
    expect(screen.getAllByText('Every trade you have logged through Lyra').length).toBeGreaterThan(0);
  });

  it('the investors intro says the Small caps held tile reads 0 when none is held', async () => {
    render(await InvestorsPage());
    expect(screen.getByText(/it reads 0 when no tracked book holds a small cap this quarter/)).toBeTruthy();
  });
});
