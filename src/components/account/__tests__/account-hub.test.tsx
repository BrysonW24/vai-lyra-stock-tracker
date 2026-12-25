// @vitest-environment jsdom
/**
 * /account on account-hub-v3.html: who you are, four settings as tiles, then the rest as a list. It replaced
 * two rows of tabs, so the facts that matter are that every screen the tabs reached is still reachable from
 * here, once, and that a tile never claims a value nobody has read.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountHub } from '@/components/account/AccountHub';
import { forgetOwner } from '@/lib/device-owner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

let pathname = '/account';
let configured = true;
let session: object | null = { user: { id: 'u1' } };
/** How the sign-in check ends when it does not answer: an error in its reply, or no reply at all. */
let check: 'answers' | 'error' | 'throws' = 'answers';
const signOut = vi.fn(async () => ({}));
const push = vi.fn();

vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => (configured ? { auth: { getSession: async () => {
            if (check === 'throws') throw new Error('no reply');
            return check === 'error' ? { data: { session: null }, error: new Error('no reply') } : { data: { session } };
          },
          signOut,
        } } : null),
}));

beforeEach(() => {
  installMemoryStorage();
  pathname = '/account';
  configured = true;
  session = { user: { id: 'u1' } };
  check = 'answers';
});
afterEach(() => {
  cleanup();
  // Each test is a page newly opened, also after one that signed out.
  forgetOwner();
  vi.clearAllMocks();
  // Here, not in a test: a failed assertion must not leave a stub behind for the next one.
  vi.unstubAllGlobals();
});

const SCREENS = ['/account/profile', '/account/notifications', '/account/schedule', '/account/ai', '/account/appearance', '/account/messages', '/account/knows', '/account/data', '/account/changes', '/account/advanced'];
const listed = (container: HTMLElement) => [...container.querySelectorAll('section[aria-label] a')].map((link) => link.getAttribute('href'));

describe('the Account list', () => {
  it('reaches every screen once, and offers sign out to a signed in reader', async () => {
    const { container } = render(<AccountHub />);
    expect(listed(container)).toEqual(SCREENS);
    (await screen.findByRole('button', { name: 'Sign out' })).click();
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/welcome'));
    expect(signOut).toHaveBeenCalledOnce();
  });

  describe('who an account is', () => {
    const who = () => screen.getByRole('region', { name: 'You' });
    const answer = (body: unknown, init?: ResponseInit) => vi.fn(async (_url: string, _init?: RequestInit) => Response.json(body, init));

    it('shows the name this device keeps, and asks the server for nothing', async () => {
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);
      window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Sam' }));
      render(<AccountHub />);
      await within(who()).findByText('Sam');
      expect(within(who()).getByText('Signed in')).toBeTruthy();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('holds the card until the name is read, then shows the account\'s own, and only reads', async () => {
      let land = (_response: Response) => {};
      const fetchSpy = vi.fn((_url: string, _init?: RequestInit) => new Promise<Response>((resolve) => { land = resolve; }));
      vi.stubGlobal('fetch', fetchSpy);
      render(<AccountHub />);
      await screen.findByRole('button', { name: 'Sign out' });
      expect(who().querySelectorAll('[data-skeleton]').length).toBeGreaterThan(0);
      expect(within(who()).queryByText('Your account')).toBeNull();
      land(Response.json({ ok: true, account: { profile: { display_name: 'Priya' } } }));
      await within(who()).findByText('Priya');
      expect(who().querySelector('[data-skeleton]')).toBeNull();
      expect(fetchSpy.mock.calls.map(([url, init]) => [url, init?.method ?? 'GET'])).toEqual([['/api/account', 'GET']]);
    });

    it('is Your account when none is saved, with nothing said to be wrong', async () => {
      vi.stubGlobal('fetch', answer({ ok: true, account: { profile: { display_name: null } } }));
      render(<AccountHub />);
      await within(who()).findByText('Your account');
      expect(screen.queryByText(/could not be read/)).toBeNull();
    });

    it('says the account could not be read when the read fails or cannot reach the server, and every row still opens', async () => {
      for (const down of [answer({ ok: false, error: 'down' }, { status: 500 }), vi.fn(async () => { throw new TypeError('offline'); })]) {
        vi.stubGlobal('fetch', down);
        const { container, unmount } = render(<AccountHub />);
        await screen.findByText('Your account could not be read just now.');
        expect(within(who()).getByText('Your account')).toBeTruthy();
        expect(listed(container)).toEqual(SCREENS);
        expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
        unmount();
      }
    });
  });

  it.each(['error', 'throws'] as const)('says the sign-in could not be checked (%s), never that the reader is signed out, and checks again on Try again', async (how) => {
    check = how;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ account: { profile: { display_name: 'Sam' } } }))));
    render(<AccountHub />);
    expect(await screen.findByText('Your sign-in could not be checked just now.')).toBeTruthy();
    expect(screen.queryByText('Not signed in')).toBeNull();
    expect(screen.queryByText('Signed in')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Create a free account' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    // Every row still opens.
    expect(screen.getByRole('link', { name: /Data and privacy/ })).toBeTruthy();

    check = 'answers';
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Signed in')).toBeTruthy();
    expect(screen.queryByText('Your sign-in could not be checked just now.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  it('offers a visitor with no session an account, not sign out', async () => {
    session = null;
    const { container } = render(<AccountHub />);
    expect((await screen.findByRole('link', { name: 'Create a free account' })).getAttribute('href')).toBe('/auth/signup');
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    expect(within(screen.getByRole('region', { name: 'You' })).getByText('Not signed in')).toBeTruthy();
    expect(within(screen.getByRole('link', { name: /^Notifications/ })).getByText('Not set')).toBeTruthy();
    expect(within(screen.getByRole('link', { name: /^Message times/ })).getByText('Not set')).toBeTruthy();
    expect(container.querySelector('[data-skeleton]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  });

  it('is titled Account on Solo too, its header reads This device, and there is no sign out', () => {
    configured = false;
    const { container } = render(<AccountHub />);
    expect(listed(container)).toEqual(SCREENS);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Account');
    // With no name saved, the header is "This device" once, not twice.
    expect(screen.getAllByText(/This device/)).toHaveLength(1);
    expect(screen.queryByText(/Solo settings|This device only/)).toBeNull();
    expect(within(container).queryByRole('button', { name: 'Sign out' })).toBeNull();
  });

  it('names the notifications row the same everywhere, and says Off on Solo without a call', () => {
    configured = false;
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const { container } = render(<AccountHub />);
    const row = container.querySelector('a[href="/account/notifications"]')?.textContent ?? '';
    expect(row).toContain('Notifications');
    expect(row).toContain('Off');
    expect(row).not.toContain('limits');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('says Your key, with its provider, only when the reader uses a key of their own', () => {
    configured = false;
    const row = (container: HTMLElement) => container.querySelector('a[href="/account/ai"]')?.textContent ?? '';
    const { container, unmount } = render(<AccountHub />);
    expect(row(container)).toBe('AIExplains only');
    unmount();
    window.localStorage.setItem('lyra.account.ai', JSON.stringify({ provider: 'anthropic', apiKey: 'sk-ant-test', model: '', mode: 'byo' }));
    const again = render(<AccountHub />);
    expect(row(again.container)).toBe('AIYour keyClaude');
    expect(again.container.querySelector('a[href="/account/ai"] img')?.getAttribute('src')).toBe('/landing/ai/claude.png');
    again.unmount();
    // A key kept while the hosted model answers is not "your key" on the list.
    window.localStorage.setItem('lyra.account.ai', JSON.stringify({ provider: 'openai', apiKey: 'sk-test', model: '', mode: 'hosted' }));
    const hosted = render(<AccountHub />);
    expect(row(hosted.container)).toBe('AIExplains only');
  });

  it('puts This device under the name a Solo reader saved', () => {
    configured = false;
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Sam' }));
    render(<AccountHub />);
    expect(screen.getByText(/Sam/)).toBeTruthy();
    expect(screen.getByText('This device')).toBeTruthy();
  });

  it('shows the theme and view and, on Solo, the message times this device keeps with the day drawn', () => {
    configured = false;
    window.localStorage.setItem('lyra-theme', 'dark');
    window.localStorage.setItem('lyra.preferences.v1', JSON.stringify({ schedule: { morning: '07:00', evening: '18:00' } }));
    render(<AccountHub viewMode="full" />);
    expect(within(screen.getByRole('link', { name: /Appearance/ })).getByText('Full view')).toBeTruthy();
    // 7:00 and 18:00 on a day drawn from midnight to midnight.
    const marks = [...screen.getByRole('link', { name: /Message times/ }).querySelectorAll<HTMLElement>('[data-sent]')].map((mark) => Number.parseFloat(mark.style.left));
    expect(marks).toHaveLength(2);
    expect(marks[0]).toBeCloseTo(29.17, 1);
    expect(marks[1]).toBeCloseTo(75, 5);
    expect(within(screen.getByRole('link', { name: /Appearance/ })).getByText('Dark')).toBeTruthy();
    expect(within(screen.getByRole('link', { name: /Message times/ })).getByText('7:00, 18:00')).toBeTruthy();
    // Appearance has its own page now (account-appearance.html, 17 Dec); /settings keeps the scan list.
    expect(screen.getByRole('link', { name: /Appearance/ }).getAttribute('href')).toBe('/account/appearance');
  });

  it('leaves out a Solo time whose slot has no days, as the times screen schedules nothing there', () => {
    configured = false;
    const keep = (schedule: object) => window.localStorage.setItem('lyra.preferences.v1', JSON.stringify({ schedule }));
    keep({ morning: '07:00', evening: '18:00', morningDays: [], days: [1, 2, 3, 4, 5] });
    render(<AccountHub />);
    expect(within(screen.getByRole('link', { name: /Message times/ })).getByText('18:00')).toBeTruthy();
    cleanup();

    keep({ morning: '07:00', evening: '18:00', morningDays: [], days: [] });
    render(<AccountHub />);
    expect(screen.getByRole('link', { name: /Message times/ }).textContent).toBe('Message timesNo times picked');
    expect(document.querySelector('[data-day-strip]')).toBeNull();
  });

  it('draws quiet hours that run past midnight at both ends of the day, and none when they are off', () => {
    configured = false;
    const spans = () => [...document.querySelectorAll<HTMLElement>('[data-quiet]')].map((span) => [Number.parseFloat(span.style.left), Number.parseFloat(span.style.width)].map(Math.round));
    const keep = (quiet: object) => window.localStorage.setItem('lyra.alertPrefs', JSON.stringify({ quietStart: '22:00', quietEnd: '06:00', ...quiet }));
    keep({ quietHoursEnabled: true });
    render(<AccountHub />);
    expect(spans()).toEqual([[0, 25], [92, 8]]);
    cleanup();
    keep({ quietHoursEnabled: false });
    render(<AccountHub />);
    expect(document.querySelector('[data-day-strip]')).toBeTruthy();
    expect(spans()).toEqual([]);
  });

  it('shows an account no times or channels it has not read: not sending yet, and no count', async () => {
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Sam' }));
    render(<AccountHub />);
    const times = screen.getByRole('link', { name: /Message times/ });
    // Not known to be an account until the session is read.
    expect(times.textContent).toBe('Message times');
    expect(within(screen.getByRole('link', { name: /Appearance/ })).getByText('Light')).toBeTruthy();
    await within(times).findByText('Not sending yet');
    expect(times.textContent).not.toMatch(/\d/);
    expect(screen.getByRole('link', { name: /^Notifications/ }).textContent).toBe('NotificationsWhere Lyra reaches you');
  });

  it('ends with its foot line and a How Lyra works link', () => {
    render(<AccountHub />);
    expect(screen.getByText(/Research only, not financial advice\./)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How Lyra works' }).getAttribute('href')).toBe('/account/how-it-works');
  });
});
