// @vitest-environment jsdom
/** The account menu may only say "Signed in" and offer Sign out when a session exists. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let session: object | null = null;
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session } }), signOut: vi.fn() } }),
}));
vi.mock('@/lib/alert-prefs', () => ({
  ALERT_MODES: [],
  readAccountSnooze: async () => undefined,
  snoozeEndLabel: () => '',
  useAlertPrefs: () => ({ prefs: { mode: 'all', mutedUntil: null, quietHoursEnabled: false }, update: vi.fn(), tempMuted: false, muteFor: vi.fn() }),
}));

import { AccountMenu } from '@/components/AccountMenu';

afterEach(cleanup);
const open = async () => {
  render(<AccountMenu />);
  fireEvent.click(screen.getByLabelText('Account menu'));
  await waitFor(() => expect(screen.getByRole('menu')).toBeTruthy());
};

describe('account menu', () => {
  it('on the demo tour (no session) claims no sign-in and offers no Sign out', async () => {
    session = null;
    await open();
    await waitFor(() => expect(screen.getByText('Not signed in')).toBeTruthy());
    expect(screen.queryByText('Signed in')).toBeNull();
    expect(screen.queryByText('Sign out')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Not signed in' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Create account' }).getAttribute('href')).toBe('/auth/signup');
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    expect(screen.getByRole('menuitem', { name: 'Account' }).getAttribute('href')).toBe('/account');
    expect(screen.getAllByRole('menuitem', { name: 'Take the tour' })).toHaveLength(1);
    expect(screen.queryByText('Demo tour')).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Your Activity' }).getAttribute('href')).toBe('/usage');
  });

  it('with a session says so and offers Sign out', async () => {
    session = { user: { id: 'u' } };
    await open();
    await waitFor(() => expect(screen.getByText('Signed in')).toBeTruthy());
    expect(screen.getByText('Sign out')).toBeTruthy();
  });
});

describe('before the session read lands', () => {
  it('states nothing either way and keeps the account controls', async () => {
    session = { user: { id: 'u' } };
    vi.resetModules();
    render(<AccountMenu />);
    fireEvent.click(screen.getByLabelText('Account menu'));
    expect(screen.queryByText('Not signed in')).toBeNull();
    expect(screen.queryByText('Demo tour')).toBeNull();
    expect(screen.getByText('Sign out')).toBeTruthy();
  });
});
