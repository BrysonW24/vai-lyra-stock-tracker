// @vitest-environment jsdom
/**
 * /account is one list. It replaced two rows of tabs, so the facts that matter are that every screen
 * the tabs reached is still reachable from the list, once, and that each screen has one way back.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountHub } from '@/components/account/AccountHub';
import { forgetOwner } from '@/lib/device-owner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

let pathname = '/account';
let configured = true;
let session: object | null = { user: { id: 'u1' } };
const signOut = vi.fn(async () => ({}));
const push = vi.fn();

vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => (configured ? { auth: { getSession: async () => ({ data: { session } }), signOut } } : null),
}));

beforeEach(() => {
  installMemoryStorage();
  pathname = '/account';
  configured = true;
  session = { user: { id: 'u1' } };
});
afterEach(() => {
  cleanup();
  // Each test is a page newly opened, also after one that signed out.
  forgetOwner();
  vi.clearAllMocks();
  // Here, not in a test: a failed assertion must not leave a stub behind for the next one.
  vi.unstubAllGlobals();
});

const SCREENS = ['/account/profile', '/account/ai', '/account/notifications', '/account/schedule', '/account/data', '/account/knows', '/account/changes', '/account/messages', '/account/appearance', '/account/advanced'];
const listed = (container: HTMLElement) => [...container.querySelectorAll('section[aria-label] a')].map((link) => link.getAttribute('href'));

describe('the Account list', () => {
  it('reaches every screen once, and offers sign out to a signed in reader', async () => {
    const { container } = render(<AccountHub />);
    expect(listed(container)).toEqual(SCREENS);
    (await screen.findByRole('button', { name: 'Sign out' })).click();
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/welcome'));
    expect(signOut).toHaveBeenCalledOnce();
  });

  it('shows an account the currency saved on the server, not this device\'s default', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, account: { profile: { base_currency: 'USD' } } })));
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ baseCurrency: 'AUD' }));
    const { container } = render(<AccountHub />);
    await vi.waitFor(() => expect(container.querySelector('a[href="/account/profile"]')?.textContent).toContain('USD'));
    expect(container.querySelector('a[href="/account/profile"]')?.textContent).not.toContain('AUD');
  });

  describe('an account\'s currency on the Profile row', () => {
    const row = (container: HTMLElement) => container.querySelector('a[href="/account/profile"]')?.textContent ?? '';
    const answer = (body: unknown, init?: ResponseInit) => vi.fn(async (_url: string, _init?: RequestInit) => Response.json(body, init));

    it('shows a saved AUD, never the device\'s copy', async () => {
      vi.stubGlobal('fetch', answer({ ok: true, account: { profile: { base_currency: 'AUD' } } }));
      window.localStorage.setItem('lyra.account.profile', JSON.stringify({ baseCurrency: 'USD' }));
      const { container } = render(<AccountHub />);
      await vi.waitFor(() => expect(row(container)).toContain('AUD'));
      expect(row(container)).not.toContain('USD');
    });

    it('says Not set when the account has none saved, not a guess', async () => {
      vi.stubGlobal('fetch', answer({ ok: true, account: { profile: { base_currency: null } } }));
      window.localStorage.setItem('lyra.account.profile', JSON.stringify({ baseCurrency: 'AUD' }));
      const { container } = render(<AccountHub />);
      await vi.waitFor(() => expect(row(container)).toContain('Not set'));
      expect(row(container)).not.toMatch(/AUD|USD/);
    });

    it('says Could not be read when the read fails, and when it cannot reach the server', async () => {
      vi.stubGlobal('fetch', answer({ ok: false, error: 'down' }, { status: 500 }));
      const { container, unmount } = render(<AccountHub />);
      await vi.waitFor(() => expect(row(container)).toContain('Could not be read'));
      expect(row(container)).not.toMatch(/AUD|USD|Not set/);
      unmount();
      vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
      const again = render(<AccountHub />);
      await vi.waitFor(() => expect(row(again.container)).toContain('Could not be read'));
    });

    it('only reads on load: opening Account writes no currency', async () => {
      const fetchSpy = answer({ ok: true, account: { profile: { base_currency: null } } });
      vi.stubGlobal('fetch', fetchSpy);
      const { container } = render(<AccountHub />);
      await vi.waitFor(() => expect(row(container)).toContain('Not set'));
      expect(fetchSpy).toHaveBeenCalled();
      for (const [, init] of fetchSpy.mock.calls) expect((init?.method ?? 'GET').toUpperCase()).toBe('GET');
    });
  });

  it('offers a visitor with no session an account, not sign out', async () => {
    session = null;
    render(<AccountHub />);
    expect((await screen.findByRole('link', { name: 'Create a free account' })).getAttribute('href')).toBe('/auth/signup');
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

  it('shows no currency on Solo until one was chosen, and shows a stored one as it is', () => {
    configured = false;
    const { container, unmount } = render(<AccountHub />);
    expect(container.querySelector('a[href="/account/profile"]')?.textContent).not.toMatch(/AUD|USD/);
    unmount();
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ baseCurrency: 'AUD' }));
    const again = render(<AccountHub />);
    expect(again.container.querySelector('a[href="/account/profile"]')?.textContent).toContain('AUD');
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

  it('names the AI provider only when the reader uses a key of their own', () => {
    configured = false;
    const row = (container: HTMLElement) => container.querySelector('a[href="/account/ai"]')?.textContent ?? '';
    const { container, unmount } = render(<AccountHub />);
    expect(row(container)).toBe('AI');
    unmount();
    window.localStorage.setItem('lyra.account.ai', JSON.stringify({ provider: 'anthropic', apiKey: 'sk-ant-test', model: '', mode: 'byo' }));
    const again = render(<AccountHub />);
    expect(row(again.container)).toContain('Anthropic, your key');
    again.unmount();
    // A key kept while the hosted model answers is not "your key" on the list.
    window.localStorage.setItem('lyra.account.ai', JSON.stringify({ provider: 'openai', apiKey: 'sk-test', model: '', mode: 'hosted' }));
    const hosted = render(<AccountHub />);
    expect(row(hosted.container)).toBe('AI');
  });

  it('puts This device under the name a Solo reader saved', () => {
    configured = false;
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Sam' }));
    render(<AccountHub />);
    expect(screen.getByText(/Sam/)).toBeTruthy();
    expect(screen.getByText('This device')).toBeTruthy();
  });

  it('shows the theme and, on Solo, the message times this device keeps', () => {
    configured = false;
    window.localStorage.setItem('lyra-theme', 'dark');
    window.localStorage.setItem('lyra.preferences.v1', JSON.stringify({ schedule: { morning: '07:00', evening: '18:00' } }));
    render(<AccountHub />);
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
    expect(screen.getByRole('link', { name: /Message times/ }).textContent).toBe('Message times');
  });

  it('asks the server for nothing but the session, so an account shows no times it has not read', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    render(<AccountHub />);
    expect(screen.getByRole('link', { name: /Message times/ }).textContent).toBe('Message times');
    expect(within(screen.getByRole('link', { name: /Appearance/ })).getByText('Light')).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('ends with its foot line and a How Lyra works link', () => {
    render(<AccountHub />);
    expect(screen.getByText(/Research only, not financial advice\./)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How Lyra works' }).getAttribute('href')).toBe('/account/how-it-works');
  });
});
