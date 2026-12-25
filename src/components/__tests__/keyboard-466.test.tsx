// @vitest-environment jsdom
/**
 * Keyboard use (board row 466; audit V4-154, V4-156, V4-159, V4-117). Renders the real shell,
 * Explore menu, Quick tour and help tip, presses real keys, and reads where focus is.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import Loading from '@/app/loading';
import { AppShellClient } from '@/components/AppShellClient';
import { ProductTour } from '@/components/ProductTour';
import { TickerLogo } from '@/components/TickerLogo';
import { TickerQuickSearch } from '@/components/TickerQuickSearch';
import { MetricHelp } from '@/components/education/MetricHelp';
import { focusableWithin } from '@/lib/focus-trap';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
// A stored logo for NVDA, so the silent-logo check below renders a real image.
vi.mock('@/lib/generated/ticker-logo-manifest.json', () => ({ default: { NVDA: '/logos/NVDA.png' } }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));

const data = { generatedFrom: 'sample', latestRun: { finishedAt: null, status: 'success', timeframe: '1h' } } as unknown as DashboardData;
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  Element.prototype.scrollIntoView = vi.fn();
  // jsdom lays nothing out, so every rendered control counts as visible.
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

const shell = (viewMode: 'simple' | 'full' = 'simple') =>
  render(
    <AppShellClient data={data} viewMode={viewMode} shortNav={false}>
      <p>page</p>
    </AppShellClient>,
  );
const press = (key: string, shiftKey = false) => fireEvent.keyDown(document.activeElement ?? document.body, { key, shiftKey });
const focused = () => document.activeElement as HTMLElement;

describe('the start of the Tab order', () => {
  it('is a "Skip to content" link that lands on the page', () => {
    shell();
    const first = focusableWithin(document.body)[0];
    expect(first.textContent).toBe('Skip to content');
    expect(first.getAttribute('href')).toBe('#main');
    const main = document.querySelector('main')!;
    expect(main.id).toBe('main');
    // Focusable by the link, not a Tab stop of its own.
    expect(main.getAttribute('tabindex')).toBe('-1');
  });

  it.each(['simple', 'full'] as const)('names every %s home link, and keeps the Full rail logo out of the Tab order', (mode) => {
    shell(mode);
    const home = [...document.querySelectorAll<HTMLAnchorElement>('aside a[href="/"], header a[href="/"]')].filter((a) => !a.closest('nav'));
    expect(home.length).toBe(mode === 'simple' ? 2 : 3);
    for (const link of home) expect(link.getAttribute('aria-label')).toBe('Lyra home');
    if (mode === 'full') expect(document.querySelector<HTMLElement>('aside > a[href="/"]')!.tabIndex).toBe(-1);
  });
});

describe('the Explore menu', () => {
  const open = () => {
    shell();
    const opener = document.querySelector<HTMLElement>('button[aria-haspopup="dialog"][aria-expanded]')!;
    opener.focus();
    fireEvent.click(opener);
    return { opener, dialog: screen.getByRole('dialog') };
  };

  it('opens on Close, with one close button in the Tab order', () => {
    const { dialog } = open();
    expect(focused().getAttribute('aria-label')).toBe('Close');
    const closers = [...dialog.querySelectorAll<HTMLElement>('button[aria-label^="Close"]')];
    expect(closers.length).toBe(2);
    expect(closers.filter((button) => button.tabIndex >= 0).length).toBe(1);
  });

  it('keeps Tab inside the menu in both directions', () => {
    const { dialog } = open();
    const stops = focusableWithin(dialog);
    expect(stops.length).toBeGreaterThan(5);
    const [first, last] = [stops[0], stops[stops.length - 1]];

    last.focus();
    press('Tab');
    expect(focused()).toBe(first);

    press('Tab', true);
    expect(focused()).toBe(last);

    // Focus that got out (a click on the page behind) is pulled back in.
    (document.querySelector('main') as HTMLElement).focus();
    press('Tab');
    expect(dialog.contains(focused())).toBe(true);
  });

  it('closes on Escape and puts focus back on the Explore button', () => {
    const { opener } = open();
    press('Escape');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(focused()).toBe(opener);
  });
});

describe('the Quick tour', () => {
  const open = () => {
    render(<button type="button">before</button>);
    screen.getByText('before').focus();
    render(<ProductTour />);
    return screen.getByRole('dialog');
  };

  it('is a named dialog with focus on Next', () => {
    const dialog = open();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)!.textContent).toBe('Quick tour, 1 of 3');
    expect(screen.getByRole('heading', { name: 'This is Home' })).toBeTruthy();
    expect(focused().textContent).toContain('Next');
  });

  it('keeps Tab inside the card', () => {
    const dialog = open();
    const stops = focusableWithin(dialog);
    stops[stops.length - 1].focus();
    press('Tab');
    expect(focused()).toBe(stops[0]);
    screen.getByText('before').focus();
    press('Tab');
    expect(dialog.contains(focused())).toBe(true);
  });

  it('Escape skips the tour, remembers it, and returns focus', () => {
    open();
    press('Escape');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store.get('lyra.tourSeen')).toBe('true');
    expect(focused()).toBe(screen.getByText('before'));
  });
});

describe('the page under an open panel', () => {
  const layout = (shown: number) => Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: shown });
  afterEach(() => {
    delete (document.documentElement as { clientWidth?: number }).clientWidth;
    document.body.removeAttribute('style');
  });

  it('keeps the room its scroll bar took, so nothing moves sideways, and gives it back on closing', () => {
    layout(window.innerWidth - 8);
    document.body.style.paddingRight = '4px';
    render(<ProductTour />);
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body.style.paddingRight).toBe('12px');
    press('Escape');
    expect(document.body.style.overflow).toBe('');
    expect(document.body.style.paddingRight).toBe('4px');
  });

  it('measures the bar before the panel is on the page: measured after, Safari leaves the cover short of the screen', () => {
    const panelWasThere: boolean[] = [];
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      get: () => {
        panelWasThere.push(document.querySelector('[role="dialog"]') !== null);
        return window.innerWidth - 8;
      },
    });
    render(<ProductTour />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(document.body.style.paddingRight).toBe('8px');
    expect(panelWasThere.length).toBeGreaterThan(0);
    expect(panelWasThere).not.toContain(true);
  });

  it('adds nothing on a phone, where the bar takes no room', () => {
    layout(window.innerWidth);
    render(<ProductTour />);
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body.style.paddingRight).toBe('');
  });
});

describe('the search box', () => {
  it('marks focus with a solid blue edge, not a half-strength one', () => {
    render(<TickerQuickSearch />);
    const box = screen.getByLabelText('Search a ticker').parentElement!;
    // Border plus a 1px ring in the same solid blue: a 2px mark, like every other control.
    expect(box.className).toMatch(/(^| )focus-within:border-blue-focus( |$)/);
    expect(box.className).toMatch(/(^| )focus-within:ring-blue-focus( |$)/);
  });
});

describe('a help tip', () => {
  it('closes on Escape and puts focus back on its "?"', () => {
    render(<MetricHelp moduleId="rsi" text="How stretched the recent move is." label="RSI" />);
    const trigger = screen.getByLabelText('What is RSI');
    fireEvent.click(trigger);
    expect(screen.getByText('How stretched the recent move is.')).toBeTruthy();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    press('Escape');
    expect(screen.queryByText('How stretched the recent move is.')).toBeNull();
    expect(focused()).toBe(trigger);
  });
});

// Audit V5-063: a screen reader said "Nvidia NVDA" at every logo, and the rail had no name.
describe('what a screen reader is told', () => {
  it('names every navigation landmark in the shell', () => {
    shell();
    const navs = screen.getAllByRole('navigation', { hidden: true });
    expect(navs.length).toBeGreaterThan(1);
    for (const nav of navs) expect(nav.getAttribute('aria-label')).toBeTruthy();
    expect(new Set(navs.map((nav) => nav.getAttribute('aria-label'))).size).toBe(navs.length);
  });

  it('keeps the letter badge silent too when no logo is stored', () => {
    const { container } = render(
      <p>
        <TickerLogo symbol="ZZZZ" companyName="Zed" /> ZZZZ
      </p>,
    );
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('[title="Zed"]')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps a company logo silent, since the ticker is printed beside it', () => {
    const { container } = render(
      <p>
        <TickerLogo symbol="NVDA" companyName="Nvidia" /> NVDA
      </p>,
    );
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByLabelText('Nvidia')).toBeNull();
    expect(container.querySelector('img')?.getAttribute('alt')).toBe('');
    // A mouse still gets the company name on hover.
    expect(container.querySelector('[title="Nvidia"]')).not.toBeNull();
  });
});

// Audit V5-064: nothing noticed the phone was offline, and the loading screen was three dots.
describe('a slow or missing connection', () => {
  const setOnline = (online: boolean) => {
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
    act(() => void window.dispatchEvent(new Event(online ? 'online' : 'offline')));
  };
  afterEach(() => setOnline(true));

  it('says so across the page while offline, and stops when back online', () => {
    shell();
    expect(screen.queryByText(/you are offline/i)).toBeNull();
    setOnline(false);
    expect(screen.getByRole('status').textContent).toMatch(/You are offline\. Prices and scores will not update until you are back\./);
    setOnline(true);
    expect(screen.queryByText(/you are offline/i)).toBeNull();
  });

  it('the loading screen says it is loading, in words', () => {
    render(<Loading />);
    expect(screen.getByRole('status').textContent).toContain('Loading the page');
  });
});

