// @vitest-environment jsdom
/**
 * Data and privacy as account-data.html draws it: three list cards (Your data, Suggestions, Remove),
 * the full privacy words kept whole behind "How Lyra handles your data", and every control still
 * there under its own name.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

let configured = false;
let session: object | null = null;
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () =>
    configured
      ? { auth: { getSession: async () => ({ data: { session } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } }
      : null,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {} }), usePathname: () => '/account/data', useSearchParams: () => new URLSearchParams() }));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{"ok":true,"on":true}', { status: 200 }))));
});

afterEach(() => {
  cleanup();
  vi.resetModules();
  vi.unstubAllGlobals();
});

async function page() {
  const { AccountSettings } = await import('@/components/AccountSettings');
  render(<AccountSettings section="data" />);
  await new Promise((r) => setTimeout(r, 30));
}

const cards = () => screen.getAllByRole('region').map((card) => card.getAttribute('aria-label'));

describe('Data and privacy layout', () => {
  it('on Solo: three cards in order, rows to what Lyra knows and stored data', async () => {
    configured = false;
    await page();
    expect(cards()).toEqual(['Your data', 'Suggestions', 'Remove']);
    const yours = screen.getByRole('region', { name: 'Your data' });
    expect(within(yours).getByRole('link', { name: 'What Lyra knows' }).getAttribute('href')).toBe('/account/knows');
    expect(within(yours).getByRole('link', { name: 'Stored data' }).getAttribute('href')).toBe('/data');
    expect(within(yours).getByRole('button', { name: 'Download a copy' })).toBeTruthy();
    const clear = within(screen.getByRole('region', { name: 'Remove' })).getByRole('button', { name: 'Clear this device' });
    expect(clear.getAttribute('aria-describedby')).toBeTruthy();
    expect(clear.className).toContain('min-h-11');
    expect(clear.textContent).toContain('This browser is the only place your Solo book lives.');
    // Where the data lives shows without opening anything.
    expect(screen.getByText('Your Solo book lives only in this browser.')).toBeTruthy();
  });

  it('keeps the full privacy words whole, behind one link at the foot', async () => {
    configured = false;
    await page();
    expect(screen.queryByText('Where your data goes')).toBeNull();
    const words = screen.getByText('How Lyra handles your data').closest('details') as HTMLElement;
    expect(words.textContent).toContain('Solo keeps your profile, preferences, board layout, watchlist, portfolio, trade log and any AI key in this browser.');
    expect(words.textContent).toContain('and it is never stored.');
    // No new promise at the foot: the link heads the old paragraph.
    expect(screen.queryByText(/never sold\.$/)).toBeNull();
    expect(words.querySelector('summary')?.textContent?.trim()).toBe('How Lyra handles your data');
  });

  it('keeps the activity switch and its two-tap delete', async () => {
    configured = false;
    await page();
    const suggestions = screen.getByRole('region', { name: 'Suggestions' });
    expect(within(suggestions).getByRole('switch', { name: 'Keep the tickers I open and search' })).toBeTruthy();
    expect(suggestions.textContent).toContain('Kept in this browser, to make suggestions.');
    expect(suggestions.textContent).toContain('Switching it off stops new keeping at once.');
    const erase = within(suggestions).getByRole('button', { name: 'Delete what was kept' });
    fireEvent.click(erase);
    expect(within(suggestions).getByRole('button', { name: 'Tap again to delete it' })).toBeTruthy();
  });

  it('signed out: no Suggestions card, and the clear says only this browser is touched', async () => {
    configured = true;
    session = null;
    await page();
    expect(cards()).toEqual(['Your data', 'Remove']);
    const remove = screen.getByRole('region', { name: 'Remove' });
    expect(remove.textContent).toContain('Only what this browser keeps is removed.');
    expect(screen.getByText('Your preferences are on this device.')).toBeTruthy();
    expect(within(remove).queryByRole('button', { name: 'Review account deletion' })).toBeNull();
  });

  it('signed in: export in Your data, the deletion review in Remove', async () => {
    configured = true;
    session = { user: { id: 'u1' } };
    await page();
    const remove = await screen.findByRole('region', { name: 'Remove' });
    expect(await within(remove).findByRole('button', { name: 'Review account deletion' })).toBeTruthy();
    const clear = within(remove).getByRole('button', { name: 'Clear this device' });
    expect([...clear.querySelectorAll('.block')].map((line) => line.textContent)).toEqual(['Clears what this browser keeps.', 'Your account is not touched.']);
    expect(screen.getByText('Your account syncs across devices.')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Your data' })).getByRole('link', { name: 'Export my data' }).getAttribute('href')).toBe('/api/account/export');
  });
});
