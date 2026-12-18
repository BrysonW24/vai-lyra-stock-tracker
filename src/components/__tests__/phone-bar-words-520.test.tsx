// @vitest-environment jsdom
/**
 * Row 520 (audit v5 A8, A9). On a phone the top bar is logo, search and account: the alert pill
 * leaves the bar below 640px, the Live Wire bell below 768px (signed in, the bar ran past a 640px
 * screen with it), and the account menu lists Live Wire instead. The
 * reader-facing words drop the leftovers the 13 Dec walk found: "MACD Hist", "this console" and the
 * "Buy Review / Watch / Do Not Add" line on /transparency.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountMenu } from '@/components/AccountMenu';
import { AppShellClient } from '@/components/AppShellClient';
import { buildAiSystemCard, renderSystemCardMarkdown } from '@/lib/ai/system-card';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true, createSupabaseBrowserClient: () => null }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));

const data = { generatedFrom: 'supabase', latestRun: { finishedAt: null, status: 'success', timeframe: '1h' } } as unknown as DashboardData;

const BREAKPOINTS = { sm: 640, md: 768, lg: 1024, xl: 1280 } as const;
const SHOWN = /^(?:flex|grid|inline-flex|inline|block|contents)$/;

/** Shown at `width` px: false when an ancestor is display:none at that width by its Tailwind classes. */
function shownAt(el: HTMLElement, width: number): boolean {
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const classes = node.className && typeof node.className === 'string' ? node.className.split(/\s+/) : [];
    let shown = !classes.includes('hidden');
    for (const [bp, min] of Object.entries(BREAKPOINTS)) {
      if (width < min) continue;
      if (classes.includes(`${bp}:hidden`)) shown = false;
      if (classes.some((c) => c.startsWith(`${bp}:`) && SHOWN.test(c.slice(bp.length + 1)))) shown = true;
      for (const [to, max] of Object.entries(BREAKPOINTS)) {
        if (width < max && classes.includes(`${bp}:max-${to}:hidden`)) shown = false;
      }
    }
    if (!shown) return false;
  }
  return true;
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true })));
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the phone top bar is logo, search and account (A8)', () => {
  it('keeps the Live Wire bell out of the bar below 768px and in it from 768px', () => {
    render(
      <AppShellClient data={data} viewMode="simple" shortNav={false}>
        <p>page</p>
      </AppShellClient>,
    );
    const header = document.querySelector('header')!;
    const wire = header.querySelector<HTMLElement>('[aria-label="Latest news"]')!;
    expect(shownAt(wire, 375)).toBe(false);
    expect(shownAt(wire, 700)).toBe(false);
    expect(shownAt(wire, 768)).toBe(true);

    const shownOnPhone = [...header.querySelectorAll<HTMLElement>('a, button, input')]
      .filter((el) => shownAt(el, 375))
      .map((el) => el.getAttribute('aria-label') ?? el.getAttribute('placeholder') ?? el.textContent?.trim());
    expect(shownOnPhone).toContain('Account menu');
    expect(shownOnPhone).not.toContain('Latest news');
    expect(shownOnPhone.some((label) => /^Alerts|^Solo/.test(label ?? ''))).toBe(false);
  });

  it('lists Live Wire in the account menu below 768px only', () => {
    render(<AccountMenu />);
    fireEvent.click(screen.getByRole('button', { name: /Account menu/ }));
    const wire = screen.getByRole('menuitem', { name: /Latest news/ });
    expect(wire.getAttribute('href')).toBe('/wire');
    expect(shownAt(wire, 375)).toBe(true);
    expect(shownAt(wire, 700)).toBe(true);
    expect(shownAt(wire, 768)).toBe(false);
  });
});

describe('the words a reader meets (A9 leftovers)', () => {
  it('the /transparency doctrine names measured states, not "Buy Review / Watch / Do Not Add"', () => {
    const markdown = renderSystemCardMarkdown(buildAiSystemCard());
    expect(markdown).not.toMatch(/Buy Review|Do Not Add/);
    expect(markdown).toContain('never "buy now"');
    expect(markdown).not.toContain('—');
  });
});
