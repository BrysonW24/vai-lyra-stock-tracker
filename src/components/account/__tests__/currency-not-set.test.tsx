// @vitest-environment jsdom
/**
 * Base currency says "Not set" until the reader picks one - signed in and on Solo - and saving a name never
 * writes the device's old AUD default as if it were a choice. A currency already stored on a device is left
 * alone, and an AUD with no pick behind it shows as Not set so that picking AUD is a real pick.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

let configured = true;
let saved: string | null = null;
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/account/profile', useSearchParams: () => new URLSearchParams() }));

const posts: Array<Record<string, unknown>> = [];
beforeEach(() => {
  installMemoryStorage();
  posts.length = 0;
  configured = true;
  saved = null;
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return Response.json({ ok: true }); }
    return Response.json({ ok: true, account: { profile: { base_currency: saved } } });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const open = async () => {
  const { AccountSettings } = await import('@/components/AccountSettings');
  render(<AccountSettings section="profile" />);
  return screen.getByLabelText('Base currency') as HTMLSelectElement;
};
const device = () => JSON.parse(window.localStorage.getItem('lyra.account.profile') ?? 'null') as { baseCurrency?: string; displayName?: string } | null;
const saveName = () => {
  fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Sam' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
};

describe('signed in with no currency saved', () => {
  it('says Not set even when this device holds an old AUD, and a name-only save sends no currency', async () => {
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: '', baseCurrency: 'AUD' }));
    const select = await open();
    await waitFor(() => expect(select.selectedOptions[0]?.textContent).toBe('Not set'));
    expect(select.value).toBe('');
    saveName();
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ displayName: 'Sam' });
  });

  it('sends the currency once the reader picks one', async () => {
    const select = await open();
    await waitFor(() => expect(select.selectedOptions[0]?.textContent).toBe('Not set'));
    fireEvent.change(select, { target: { value: 'AUD' } });
    expect(select.value).toBe('AUD');
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ baseCurrency: 'AUD' });
  });

  it('still shows the currency the account saved', async () => {
    saved = 'GBP';
    const select = await open();
    await waitFor(() => expect(select.value).toBe('GBP'));
  });
});

describe('while the account is still being read', () => {
  it('says Reading... and then Not set once the account says none', async () => {
    let release: () => void = () => {};
    const hold = new Promise<void>((resolve) => { release = resolve; });
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return Response.json({ ok: true });
      await hold;
      return Response.json({ ok: true, account: { profile: { base_currency: null } } });
    }));
    const select = await open();
    expect(select.selectedOptions[0]?.textContent).toBe('Reading...');
    await waitFor(() => expect(screen.getByLabelText('Base currency')).toBeTruthy());
    release();
    await waitFor(() => expect(select.selectedOptions[0]?.textContent).toBe('Not set'));
  });

  it('says Reading... and then the saved currency', async () => {
    saved = 'GBP';
    const select = await open();
    expect(select.selectedOptions[0]?.textContent).toBe('Reading...');
    await waitFor(() => expect(select.value).toBe('GBP'));
  });
});

describe('Solo', () => {
  beforeEach(() => { configured = false; });

  it('says Not set for a device that never chose, and saving a name writes no currency', async () => {
    const select = await open();
    expect(select.selectedOptions[0]?.textContent).toBe('Not set');
    saveName();
    await waitFor(() => expect(device()?.baseCurrency).toBe(''));
    expect(device()).not.toBeNull();
  });

  it('shows an unmarked stored AUD as Not set, and a name-only save leaves the value and the marker as they are', async () => {
    configured = false;
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: '', baseCurrency: 'AUD' }));
    const select = await open();
    expect(select.selectedOptions[0]?.textContent).toBe('Not set');
    saveName();
    await waitFor(() => expect(device()?.displayName).toBe('Sam'));
    expect(device()?.baseCurrency).toBe('AUD');
    expect(device()).not.toHaveProperty('baseCurrencyChosen');
  });

  it('keeps a currency other than AUD already stored on the device, through a name-only save', async () => {
    configured = false;
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: '', baseCurrency: 'NZD' }));
    const select = await open();
    await waitFor(() => expect(select.value).toBe('NZD'));
    saveName();
    await waitFor(() => expect(device()?.displayName).toBe('Sam'));
    expect(device()?.baseCurrency).toBe('NZD');
  });

  it('makes picking AUD a real pick: it is marked, and Home\'s reader then uses it', async () => {
    configured = false;
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: '', baseCurrency: 'AUD' }));
    const { soloCurrency } = await import('@/lib/solo-currency');
    expect(soloCurrency()).toBeNull();
    const select = await open();
    fireEvent.change(select, { target: { value: 'AUD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(device()).toMatchObject({ baseCurrency: 'AUD', baseCurrencyChosen: true }));
    expect(soloCurrency()).toBe('AUD');
  });

  it('writes the currency the reader picks', async () => {
    const select = await open();
    fireEvent.change(select, { target: { value: 'NZD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(device()?.baseCurrency).toBe('NZD'));
  });
});
