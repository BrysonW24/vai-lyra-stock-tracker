// @vitest-environment jsdom
/** Audit V4-148 (row 464): the desktop left rail shows a word under each icon, not a hover tip. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShellClient } from '@/components/AppShellClient';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/DemoConversionCta', () => ({ DemoConversionCta: () => null }));
vi.mock('@/components/AiTrialSplash', () => ({ AiTrialSplash: () => null }));
vi.mock('@/components/AlertStatusBadge', () => ({ AlertStatusBadge: () => null }));
vi.mock('@/components/AccountMenu', () => ({ AccountMenu: () => null }));
vi.mock('@/components/TickerQuickSearch', () => ({ TickerQuickSearch: () => null }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));

const data = { generatedFrom: 'supabase', latestRun: { finishedAt: null, status: 'success', timeframe: '1h' } } as unknown as DashboardData;

afterEach(cleanup);

describe('left rail', () => {
  it('names every icon in words: Home first, and Explore at the end', () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(
      <AppShellClient data={data} viewMode="full" shortNav={false}>
        <p>page</p>
      </AppShellClient>,
    );
    const items = [...document.querySelectorAll('aside nav a, aside nav button')];
    expect(items.length).toBeGreaterThanOrEqual(5);
    for (const item of items) {
      const label = item.querySelector('[data-rail-label]');
      expect(label?.textContent?.trim(), item.outerHTML.slice(0, 80)).toBeTruthy();
    }
    const words = items.map((i) => i.querySelector('[data-rail-label]')!.textContent);
    expect(words[0]).toBe('Home');
    expect(words.at(-1)).toBe('Explore');
  });
});
