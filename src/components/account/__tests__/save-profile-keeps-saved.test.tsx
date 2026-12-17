// @vitest-environment jsdom
/** Save profile sends only what the reader changed: editing a name never sends the device's AUD default or the region as a timezone. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

let readable = true;
let saved = 'GBP';
let hold: Promise<void> | null = null;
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
  saved = 'GBP';
  hold = null;
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return Response.json({ ok: true }); }
    if (hold) await hold;
    return readable ? Response.json({ ok: true, account: { profile: { base_currency: saved } } }) : new Response('no', { status: 500 });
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

  it('shows a saved currency that is not in the list, and keeps it through a name-only save', async () => {
    saved = 'CHF';
    const select = await open();
    await waitFor(() => expect(select.value).toBe('CHF'));
    expect(Array.from(select.options).map((o) => o.value)).toContain('CHF');
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Sam' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ displayName: 'Sam' });
  });

  it('a save made while the currency is still being read sends no currency, and the saved one then shows', async () => {
    saved = 'CHF';
    let release: () => void = () => {};
    hold = new Promise<void>((resolve) => { release = resolve; });
    const select = await open();
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Sam' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ displayName: 'Sam' });
    release();
    await waitFor(() => expect(select.value).toBe('CHF'));
  });
});
