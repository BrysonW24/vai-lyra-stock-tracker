// @vitest-environment jsdom
/**
 * The Explore menu (board row 427; audit V4-033, V4-034; rebuilt to the founder's mockup, 13 Dec).
 * Renders the real shell, opens the menu and reads what is drawn.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellClient } from '@/components/AppShellClient';
import { OPEN_LAUNCHER_EVENT } from '@/lib/launcher-events';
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

  it('calls the first page Home, as its own heading and the desktop header do', () => {
    const { pages } = openMenu('simple');
    expect(pages()[0].textContent).toContain('Home');
    expect(pages()[0].textContent).not.toContain('Command');
    expect(document.querySelector('header nav a[href="/"]')!.textContent).toContain('Home');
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
      expect(fold.className).toContain('min-h-[56px]');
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

  it('opens with the group holding the page you are on unfolded, and that row marked', () => {
    phone = true;
    path = '/radar';
    const { menu } = openMenu('simple');
    expect(within(menu).getByRole('button', { name: /^Discover/ }).getAttribute('aria-expanded')).toBe('true');
    expect(menu.querySelector('a[aria-current="page"]')!.getAttribute('href')).toBe('/radar');
  });

  it('closes the group holding the page you are on when you tap it, and opens it again', () => {
    phone = true;
    path = '/radar';
    const { menu } = openMenu('simple');
    const fold = within(menu).getByRole('button', { name: /^Discover/ });
    fireEvent.click(fold);
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(group(menu, 'Discover')).toEqual([]);
    fireEvent.click(fold);
    expect(fold.getAttribute('aria-expanded')).toBe('true');
    expect(group(menu, 'Discover')).toContain('/radar');
  });

  it('gives Close a 44px target and group names 12px type', () => {
    phone = true;
    const { menu } = openMenu('simple');
    expect(within(menu).getByLabelText('Close').className).toMatch(/\bh-11 w-11\b/);
    expect(within(menu).getByText('Your desk').className).toContain('text-xs');
  });

  it('gives Customise a 44px target and 12px type at every width, not only on a phone', () => {
    const { menu } = openMenu('full');
    // By text, not role: jsdom cannot work out the header's safe-area padding that a role query reads.
    const customise = within(menu).getByText('Customise', { selector: 'button' });
    expect(customise.className).toMatch(/(^|\s)min-h-11(\s|$)/);
    expect(customise.className).toMatch(/(^|\s)text-xs(\s|$)/);
  });
});

describe('the evening briefing', () => {
  it('is called Evening Brief in the menu while it is switched on', () => {
    const { menu } = openMenu('full');
    expect(within(menu).getByRole('link', { name: 'Evening Brief' }).getAttribute('href')).toBe('/briefing');
  });

  it('says paused on a bar that pinned it while it is switched off, and is not in the menu', () => {
    window.localStorage.setItem('lyra.nav.primaries.v1', JSON.stringify(['/', '/briefing']));
    render(
      <AppShellClient data={data} viewMode="full" showBriefingInExplore={false}>
        <p>page</p>
      </AppShellClient>,
    );
    expect(document.querySelector('a[href="/briefing"][title]')!.getAttribute('title')).toBe('Evening Brief (paused)');
    fireEvent.click(document.querySelector<HTMLElement>('button[aria-haspopup="dialog"][aria-expanded]')!);
    expect(screen.getByRole('dialog').querySelector('a[href="/briefing"]')).toBeNull();
  });
});

describe('the short bar keeps its promise', () => {
  it('shows every page under Research, with no fold', () => {
    const { menu, hrefs } = openMenu('simple', true);
    expect(within(menu).queryByRole('button', { expanded: false })).toBeNull();
    expect(hrefs().length).toBe(6 + 32 + 2);
  });
});

describe('a wider screen keeps the whole map open, the same in Simple and Full', () => {
  it.each(['simple', 'full'] as const)('shows every group open in %s view, and calls the first page Home', (view) => {
    const { menu, pages, hrefs } = openMenu(view);
    expect(within(menu).queryByRole('button', { expanded: false })).toBeNull();
    for (const name of ['Your desk', ...GROUPS]) expect(within(menu).getByText(name)).toBeTruthy();
    expect(hrefs().length).toBe(6 + 32 + 2);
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
    for (const button of [simple, full]) expect(button.className.split(' ')).toContain('min-h-11');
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

  it('finds Ask Lyra, which opens Ask and closes the menu', () => {
    const asked: unknown[] = [];
    const heard = (event: Event) => asked.push((event as CustomEvent).detail);
    window.addEventListener(OPEN_LAUNCHER_EVENT, heard);
    const { menu } = search('ask');
    fireEvent.click(within(menu).getByRole('button', { name: 'Ask Lyra' }));
    window.removeEventListener(OPEN_LAUNCHER_EVENT, heard);
    expect(asked).toEqual([{ slot: 'chat', ask: undefined }]);
    expect(screen.queryByLabelText('Search pages')).toBeNull();
  });

  it('finds Track Record by the words it had before, and says so', () => {
    const { menu, hrefs } = search('how past signals');
    expect(hrefs()).toContain('/track-record');
    expect(within(menu).getByText('was How past signals did')).toBeTruthy();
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
  it('keeps Scan list, What\'s new and Send feedback at the foot of the menu', () => {
    const { menu, hrefs } = openMenu('full');
    expect(hrefs().slice(-2)).toEqual(['/settings', '/whats-new']);
    // Named as the page it opens is titled (ruled 21 Dec), not Settings.
    expect(within(menu).getByRole('link', { name: 'Scan list' }).getAttribute('href')).toBe('/settings');
    expect(within(menu).queryByRole('link', { name: 'Settings' })).toBeNull();
    expect(within(menu).getByRole('button', { name: 'Send feedback' })).toBeTruthy();
  });

  it('hides the foot while searching, and a search still finds Scan list, What\'s new and Send feedback', () => {
    const { menu, hrefs } = openMenu('full');
    const box = within(menu).getByLabelText('Search pages');
    const results = () => within(within(menu).getByRole('region', { name: 'Search results' }));

    fireEvent.change(box, { target: { value: 'radar' } });
    expect(hrefs()).not.toContain('/settings');
    expect(hrefs()).not.toContain('/whats-new');
    expect(within(menu).queryByRole('button', { name: 'Send feedback' })).toBeNull();

    // Its old name still finds it, under its new one.
    fireEvent.change(box, { target: { value: 'settings' } });
    expect(results().getByRole('link', { name: 'Scan list' }).getAttribute('href')).toBe('/settings');
    expect(hrefs().filter((href) => href === '/settings')).toHaveLength(1);
    expect(results().getByText('1 page')).toBeTruthy();

    fireEvent.change(box, { target: { value: 'scan list' } });
    expect(results().getByRole('link', { name: 'Scan list' }).getAttribute('href')).toBe('/settings');

    fireEvent.change(box, { target: { value: "what's new" } });
    expect(results().getByRole('link', { name: "What's new" }).getAttribute('href')).toBe('/whats-new');

    fireEvent.change(box, { target: { value: 'feedback' } });
    expect(results().getByRole('button', { name: 'Send feedback' })).toBeTruthy();
    expect(results().getByText('1 result')).toBeTruthy();
  });
});
