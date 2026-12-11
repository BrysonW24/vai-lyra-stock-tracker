// @vitest-environment jsdom
/**
 * The Explore menu (board row 427; audit V4-033, V4-034). Renders the real shell, opens the menu
 * and reads what is drawn.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellClient } from '@/components/AppShellClient';
import type { ViewMode } from '@/lib/view-mode';
import type { DashboardData } from '@/types/scanner';

let path = '/';
vi.mock('next/navigation', () => ({ usePathname: () => path, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/AiTrialSplash', () => ({ AiTrialSplash: () => null }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));

const data = { generatedFrom: 'sample', latestRun: { finishedAt: null, status: 'success', timeframe: '1h' } } as unknown as DashboardData;

beforeEach(() => {
  path = '/';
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

function openMenu(viewMode: ViewMode, shortNav = false) {
  render(
    <AppShellClient data={data} viewMode={viewMode} shortNav={shortNav}>
      <p>page</p>
    </AppShellClient>,
  );
  fireEvent.click(document.querySelector<HTMLElement>('button[aria-haspopup="dialog"][aria-expanded]')!);
  const menu = screen.getByRole('dialog');
  const pages = () => [...menu.querySelectorAll<HTMLAnchorElement>('a[href]')];
  return { menu, pages, hrefs: () => pages().map((a) => a.getAttribute('href')) };
}

/** The links drawn under one group heading. */
function group(menu: HTMLElement, name: string): string[] {
  const heading = within(menu).getByText(name);
  return [...heading.parentElement!.parentElement!.querySelectorAll('a[href]')].map((a) => a.getAttribute('href') ?? '');
}

describe('Simple view opens on six pages', () => {
  it('shows the six desk pages, one row each, with a line on what each is for', () => {
    const { menu, pages, hrefs } = openMenu('simple');
    expect(hrefs()).toEqual(['/', '/portfolio', '/watchlist', '/plan', '/trades', '/twin']);
    for (const page of pages()) {
      const [name, gloss] = [...page.querySelectorAll('span > span')];
      expect(name.className).toContain('text-sm');
      expect(gloss.textContent!.length).toBeGreaterThan(20);
      expect(gloss.className).toContain('text-xs');
      expect(page.className).toContain('max-sm:min-h-11');
    }
    expect(within(menu).getByText('What you own and how it is doing')).toBeTruthy();
    expect(within(menu).queryByText('Discover')).toBeNull();
  });

  it('calls the first page Home, as its own heading and the rail do', () => {
    const { pages } = openMenu('simple');
    expect(pages()[0].textContent).toContain('Home');
    expect(pages()[0].textContent).not.toContain('Command');
    expect(document.querySelector('aside nav a[href="/"]')!.textContent).toContain('Home');
  });

  it('keeps the rest one tap away under "More tools", with the count', () => {
    const { menu, hrefs } = openMenu('simple');
    const more = within(menu).getByRole('button', { name: /More tools/ });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(more.className).toContain('min-h-11');

    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(within(menu).getByText('Discover')).toBeTruthy();
    expect(more.textContent).toContain(`(${hrefs().length - 6})`);

    fireEvent.click(more);
    expect(hrefs().length).toBe(6);
  });

  it('never hides the page you are on behind the fold', () => {
    path = '/radar';
    const { menu } = openMenu('simple');
    expect(within(menu).queryByRole('button', { name: /More tools/ })).toBeNull();
    expect(menu.querySelector('a[aria-current="page"]')!.getAttribute('href')).toBe('/radar');
  });
});

describe('the short bar keeps its promise', () => {
  it('shows every page under Research, with no fold', () => {
    const { menu, hrefs } = openMenu('simple', true);
    expect(within(menu).queryByRole('button', { name: /More tools/ })).toBeNull();
    expect(hrefs().length).toBeGreaterThan(40);
  });
});

describe('Full view keeps the whole map', () => {
  it('shows every group with no fold and no extra lines, and calls the first page Command', () => {
    const { menu, pages, hrefs } = openMenu('full');
    expect(within(menu).queryByRole('button', { name: /More tools/ })).toBeNull();
    for (const name of ['Your desk', 'Discover', 'Research', 'Practice', 'Learn & set up']) expect(within(menu).getByText(name)).toBeTruthy();
    expect(hrefs().length).toBeGreaterThan(40);
    expect(pages()[0].textContent).toBe('Command');
    expect(within(menu).queryByText('What you own and how it is doing')).toBeNull();
  });
});

describe('the Live Bot is not filed under "no real money" (V4-034)', () => {
  it('sits with set-up, not with practice', () => {
    const { menu } = openMenu('full');
    expect(within(menu).getByText('Test ideas with no real money')).toBeTruthy();
    expect(group(menu, 'Practice')).not.toContain('/trading');
    expect(group(menu, 'Practice')).toContain('/paper-bot');
    expect(group(menu, 'Learn & set up')).toContain('/trading');
  });
});

describe('on a phone the menu can be read and tapped', () => {
  it('gives Close a 44px target and group names 12px type', () => {
    const { menu } = openMenu('simple');
    expect(within(menu).getByLabelText('Close').className).toMatch(/max-sm:h-11 max-sm:w-11/);
    expect(within(menu).getByText('Your desk').className).toContain('max-sm:text-xs');
    expect(within(menu).getByText('What you own and act on').className).toContain('max-sm:text-xs');
  });

  it('gives the Simple and Full switch 44px buttons, and shows no pin in Simple view', async () => {
    const { ViewModeToggle } = await vi.importActual<typeof import('@/components/simple/ViewModeToggle')>('@/components/simple/ViewModeToggle');
    render(<ViewModeToggle mode="simple" hint={false} />);
    const [simple, full] = [screen.getByText('Simple'), screen.getByText('Full')];
    for (const button of [simple, full]) expect(button.className).toContain('max-sm:min-h-11');
    cleanup();

    const { menu } = openMenu('simple');
    expect(menu.querySelectorAll('a svg.lucide-pin').length).toBe(0);
  });
});
