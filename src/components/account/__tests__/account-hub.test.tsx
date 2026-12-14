// @vitest-environment jsdom
/**
 * /account is one list. It replaced two rows of tabs, so the facts that matter are that every screen
 * the tabs reached is still reachable from the list, once, and that each screen has one way back.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountHub } from '@/components/account/AccountHub';
import { BackToAccount } from '@/components/account/BackToAccount';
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
  vi.clearAllMocks();
});

const SCREENS = ['/account/profile', '/account/ai', '/account/notifications', '/account/schedule', '/account/data', '/account/knows', '/account/messages', '/settings', '/account/advanced'];
const listed = (container: HTMLElement) => [...container.querySelectorAll('section[aria-label] a')].map((link) => link.getAttribute('href'));

describe('the Account list', () => {
  it('reaches every screen once, and offers sign out to a signed in reader', async () => {
    const { container } = render(<AccountHub />);
    expect(listed(container)).toEqual(SCREENS);
    (await screen.findByRole('button', { name: 'Sign out' })).click();
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/welcome'));
    expect(signOut).toHaveBeenCalledOnce();
  });

  it('offers a visitor with no session an account, not sign out', async () => {
    session = null;
    render(<AccountHub />);
    expect((await screen.findByRole('link', { name: 'Create a free account' })).getAttribute('href')).toBe('/auth/signup');
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  });

  it('says on Solo that this is one device, with no sign out', () => {
    configured = false;
    const { container } = render(<AccountHub />);
    expect(listed(container)).toEqual(SCREENS);
    expect(screen.getByText('This device only')).toBeTruthy();
    expect(within(container).queryByRole('button', { name: 'Sign out' })).toBeNull();
  });

  it('shows the theme and, on Solo, the message times this device keeps', () => {
    configured = false;
    window.localStorage.setItem('lyra-theme', 'dark');
    window.localStorage.setItem('lyra.preferences.v1', JSON.stringify({ schedule: { morning: '07:00', evening: '18:00' } }));
    render(<AccountHub />);
    expect(within(screen.getByRole('link', { name: /Appearance/ })).getByText('Dark')).toBeTruthy();
    expect(within(screen.getByRole('link', { name: /Message times/ })).getByText('7:00, 18:00')).toBeTruthy();
  });

  it('asks the server for nothing but the session, so an account shows no times it has not read', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    render(<AccountHub />);
    expect(screen.getByRole('link', { name: /Message times/ }).textContent).toBe('Message times');
    expect(within(screen.getByRole('link', { name: /Appearance/ })).getByText('Light')).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('the way back', () => {
  it.each(SCREENS.filter((href) => href.startsWith('/account/')))('is one link to the list on %s', (path) => {
    pathname = path;
    render(<BackToAccount />);
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/account']);
  });

  it('is not drawn on the list itself', () => {
    const { container } = render(<BackToAccount />);
    expect(container.innerHTML).toBe('');
  });
});
