// @vitest-environment jsdom
/** Save profile sends only what the reader changed: editing a name never sends the device's AUD default or the region as a timezone. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

let readable = true;
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/account/profile', useSearchParams: () => new URLSearchParams() }));

const posts: Array<Record<string, unknown>> = [];
beforeEach(() => {
  installMemoryStorage();
  posts.length = 0;
  readable = true;
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return Response.json({ ok: true }); }
    return readable ? Response.json({ ok: true, account: { profile: { base_currency: 'GBP' } } }) : new Response('no', { status: 500 });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const open = async () => {
  const { AccountSettings } = await import('@/components/AccountSettings');
  render(<AccountSettings section="profile" />);
  return screen.getByLabelText('Base currency') as HTMLSelectElement;
};

describe('Save profile', () => {
  it('shows the saved currency, and sending a name alone sends no currency, timezone or region', async () => {
    const select = await open();
    await waitFor(() => expect(select.value).toBe('GBP'));
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Sam' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ displayName: 'Sam' });
  });

  it('sends the currency only when the reader changed that select', async () => {
    const select = await open();
    await waitFor(() => expect(select.value).toBe('GBP'));
    fireEvent.change(select, { target: { value: 'NZD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ baseCurrency: 'NZD' });
  });

  it('says so, and sends no currency, when the saved one cannot be read', async () => {
    readable = false;
    const select = await open();
    await waitFor(() => expect(screen.getByText(/saved currency could not be read/)).toBeTruthy());
    expect(select.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Sam' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).not.toHaveProperty('baseCurrency');
  });
});
