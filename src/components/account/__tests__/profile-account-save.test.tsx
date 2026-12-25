// @vitest-environment jsdom
/** A signed-in reader's Save: the tick waits for the account, and a save the account did not take says so. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) } }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

let accountTakes = true;
let saves = 0;

beforeEach(() => {
  installMemoryStorage();
  accountTakes = true;
  saves = 0;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (String(url).startsWith('/api/account') && init?.method === 'POST') {
      saves += 1;
      return accountTakes
        ? new Response(JSON.stringify({ ok: true }))
        : new Response(JSON.stringify({ error: 'unavailable' }), { status: 500 });
    }
    if (String(url).startsWith('/api/account')) return new Response(JSON.stringify({ account: { profile: { display_name: null, base_currency: 'AUD' } } }));
    return new Response(JSON.stringify({}));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function typeAName() {
  const { AccountSettings } = await import('@/components/AccountSettings');
  render(<AccountSettings section="profile" />);
  // The line under Save names the account once the sign-in check has answered.
  await waitFor(() => expect(screen.getByRole('link', { name: 'How it works' }).closest('p')?.textContent).toMatch(/^Saved to your account\./));
  fireEvent.change(within(screen.getByRole('region', { name: 'Profile' })).getByLabelText('Name'), { target: { value: 'Sam' } });
}

describe('Profile saved to an account', () => {
  it('shows the tick once the account has taken the save', async () => {
    await typeAName();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy());
    expect(saves).toBe(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says the account was not reached, shows no tick, and saves on Try again', async () => {
    await typeAName();
    accountTakes = false;
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const notice = await screen.findByRole('alert');
    expect(notice.textContent).toMatch(/^Not saved to your account\s*Your change is kept on this device\.\s*Try again to save it to your account\.$/);
    expect(screen.queryByText('Saved')).toBeNull();
    expect(screen.getByRole('link', { name: 'How it works' }).closest('p')?.textContent).toMatch(/^Kept on this device only\./);
    // The device did keep it, as the notice says.
    expect(JSON.parse(window.localStorage.getItem('lyra.account.profile') ?? '{}')).toMatchObject({ displayName: 'Sam' });

    accountTakes = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(saves).toBe(2);
  });
});
