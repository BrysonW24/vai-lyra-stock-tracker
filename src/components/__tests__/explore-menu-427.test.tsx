// @vitest-environment jsdom
/**
 * The Explore menu (board row 427; audit V4-033, V4-034; rebuilt to the founder's mockup, 13 Dec).
 * Renders the real shell, opens the menu and reads what is drawn.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellClient } from '@/components/AppShellClient';
import type { ViewMode } from '@/lib/view-mode';
import type { DashboardData } from '@/types/scanner';

let path = '/';
/** Whether the screen under test is phone width. */
let phone = false;
vi.mock('next/navigation', () => ({ usePathname: () => path, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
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
  phone = false;
  window.matchMedia = ((query: string) => ({ matches: phone && query.includes('max-width'), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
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

/** The links drawn in one group. */
function group(menu: HTMLElement, name: string): string[] {
  return [...menu.querySelector(`section[aria-label="${name}"]`)!.querySelectorAll('a[href]')].map((a) => a.getAttribute('href') ?? '');
}
const DESK = ['/', '/portfolio', '/watchlist', '/plan', '/trades', '/twin'];
const GROUPS = ['Discover', 'Research', 'Practice', 'Learn'];

describe('Your desk comes first', () => {
  it.each(['simple', 'full'] as const)('shows the six desk pages first in %s view, each with a line on what it is for and a 44px row', (view) => {
    const { menu, hrefs } = openMenu(view);
    expect(hrefs().slice(0, 6)).toEqual(DESK);
    for (const page of menu.querySelectorAll<HTMLElement>('section[aria-label="Your desk"] a')) {
      const [name, gloss] = [...page.querySelectorAll('span > span')];
      expect(name.textContent!.length).toBeGreaterThan(3);
      expect(gloss.textContent!.length).toBeGreaterThan(20);
      expect(gloss.className).toContain('text-xs');
      expect(page.className).toMatch(/min-h-\[60px\]/);
    }
    expect(within(menu).getByText('What you own and how it is doing')).toBeTruthy();
  });

  it('calls the first page Home, as its own heading and the rail do', () => {
    const { pages } = openMenu('simple');
    expect(pages()[0].textContent).toContain('Home');
    expect(pages()[0].textContent).not.toContain('Command');
    expect(document.querySelector('aside nav a[href="/"]')!.textContent).toContain('Home');
  });
});

describe('on a phone the other pages are one tap away, in four folded groups', () => {
  it('opens on the six desk pages, with each group closed and showing its count', () => {
    phone = true;
    const { menu, hrefs } = openMenu('simple');
    expect(hrefs().filter((href) => href !== '/settings' && href !== '/whats-new')).toEqual(DESK);
    for (const name of GROUPS) {
      const fold = within(menu).getByRole('button', { name: new RegExp(`^${name}`) });
      expect(fold.getAttribute('aria-expanded')).toBe('false');
      expect(fold.className).toContain('min-h-14');
      expect(fold.textContent).toMatch(/\d+$/);
    }
  });

  it('opens a group on a tap, lists as many pages as its count says, and closes it again', () => {
    phone = true;
    const { menu } = openMenu('simple');
    const fold = within(menu).getByRole('button', { name: /^Discover/ });
    fireEvent.click(fold);
    expect(fold.getAttribute('aria-expanded')).toBe('true');
    expect(group(menu, 'Discover')).toContain('/radar');
    expect(fold.textContent).toContain(String(group(menu, 'Discover').length));
    fireEvent.click(fold);
    expect(group(menu, 'Discover')).toEqual([]);
  });

  it('never hides the page you are on behind the fold', () => {
    phone = true;
    path = '/radar';
    const { menu } = openMenu('simple');
    expect(within(menu).getByRole('button', { name: /^Discover/ }).getAttribute('aria-expanded')).toBe('true');
    expect(menu.querySelector('a[aria-current="page"]')!.getAttribute('href')).toBe('/radar');
  });

  it('gives Close a 44px target and group names 12px type', () => {
    phone = true;
    const { menu } = openMenu('simple');
    expect(within(menu).getByLabelText('Close').className).toMatch(/\bh-11 w-11\b/);
    expect(within(menu).getByText('Your desk').className).toContain('text-xs');
  });
});

describe('the short bar keeps its promise', () => {
  it('shows every page under Research, with no fold', () => {
    const { menu, hrefs } = openMenu('simple', true);
    expect(within(menu).queryByRole('button', { expanded: false })).toBeNull();
    expect(hrefs().length).toBe(6 + 31 + 2);
  });
});

describe('a wider screen keeps the whole map open, the same in Simple and Full', () => {
  it.each(['simple', 'full'] as const)('shows every group open in %s view, and calls the first page Home', (view) => {
    const { menu, pages, hrefs } = openMenu(view);
    expect(within(menu).queryByRole('button', { expanded: false })).toBeNull();
    for (const name of ['Your desk', ...GROUPS]) expect(within(menu).getByText(name)).toBeTruthy();
    expect(hrefs().length).toBe(6 + 31 + 2);
    expect(new Set(hrefs()).size).toBe(hrefs().length);
    expect(pages()[0].textContent).toContain('Home');
  });

  it('draws an icon on every row', () => {
    const { pages } = openMenu('full');
    for (const page of pages()) expect(page.querySelector('svg'), page.getAttribute('href')!).not.toBeNull();
  });
});

describe('the Live Bot is not filed under "no real money" (V4-034)', () => {
  it('is not under Practice, nor anywhere in the menu while it is switched off', () => {
    const { menu, hrefs } = openMenu('full');
    expect(group(menu, 'Practice')).not.toContain('/trading');
    expect(group(menu, 'Practice')).toContain('/paper-bot');
    expect(hrefs()).not.toContain('/trading');
  });
});

describe('pins', () => {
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

describe('Search pages', () => {
  function search(text: string) {
    const opened = openMenu('simple');
    fireEvent.change(within(opened.menu).getByLabelText('Search pages'), { target: { value: text } });
    return opened;
  }

  it('finds a page by its plain name', () => {
    const { hrefs } = search("today's scan");
    expect(hrefs()).toContain('/radar');
  });

  it('finds a page by the name it had before, and says what that was', () => {
    const { menu, hrefs } = search('radar');
    for (const href of ['/radar', '/themes', '/investors', '/ipos']) expect(hrefs()).toContain(href);
    expect(within(menu).getByText('was Signal Radar')).toBeTruthy();
    expect(within(menu).getByText('4 pages')).toBeTruthy();
    expect(hrefs()).not.toContain('/portfolio');
  });

  it('finds an old name on a phone without opening a group first', () => {
    phone = true;
    const { hrefs } = search('Capital Flows');
    expect(hrefs()).toContain('/flows');
  });

  it('says so when nothing matches, and brings the menu back when the box is cleared', () => {
    const { menu, hrefs } = search('zzzz');
    expect(within(menu).getByText('No page matches "zzzz"')).toBeTruthy();
    fireEvent.change(within(menu).getByLabelText('Search pages'), { target: { value: '' } });
    expect(hrefs().slice(0, 6)).toEqual(DESK);
  });
});

describe('what moved off the rows is still reachable', () => {
  it('keeps Settings, What\'s new and Send feedback at the foot of the menu', () => {
    const { menu, hrefs } = openMenu('full');
    expect(hrefs().slice(-2)).toEqual(['/settings', '/whats-new']);
    expect(within(menu).getByRole('button', { name: 'Send feedback' })).toBeTruthy();
  });
});

