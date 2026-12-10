// @vitest-environment jsdom
/**
 * Board row 459. In Solo the book lives only in this browser, so "Clear local data" must say
 * everything it removes before it removes it, and offer one file of the book first.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountSettings } from '@/components/AccountSettings';
import { CLEAR_LOCAL_LABEL } from '@/lib/account';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

const BOOK: Record<string, unknown> = {
  'lyra.portfolio.holdings': [{ symbol: 'BHP', quantity: 10, costBasis: 40.5 }],
  'lyra.watchlist.items': [{ symbol: 'CBA.AX' }],
  'lyra.holding.plans': [{ symbol: 'BHP', reason: 'Dividends', level: 38, reviewDate: '2027-03-01' }],
  'lyra.trades.logs': [{ symbol: 'BHP', side: 'buy', quantity: 10 }],
  'lyra.account.profile': { displayName: 'Sam', avatarEmoji: '🦎', email: 'sam@example.com', baseCurrency: 'AUD', region: 'AU' },
  'lyra.account.lock': { enabled: true, pinHash: 'a-pin-hash' },
  'lyra.account.ai': { mode: 'byo', provider: 'openai', apiKey: 'a-secret-key', model: '' },
  'lyra.preferences.v1': { density: 'compact' },
};

let saved: { blob: Blob; name: string } | null = null;

const readText = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });

beforeEach(() => {
  installMemoryStorage();
  for (const [key, value] of Object.entries(BOOK)) window.localStorage.setItem(key, JSON.stringify(value));
  window.localStorage.setItem('someone-elses-key', 'kept');
  saved = null;
  let last: Blob | null = null;
  URL.createObjectURL = vi.fn((blob: Blob) => ((last = blob), 'blob:copy'));
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved = { blob: last!, name: this.download };
  });
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
  window.confirm = vi.fn(() => false);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const lyraKeys = () =>
  Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i)!).filter((key) => key.startsWith('lyra'));
const openSheet = () => {
  render(<AccountSettings section="account" />);
  fireEvent.click(screen.getByRole('button', { name: CLEAR_LOCAL_LABEL }));
  return screen.getByRole('alertdialog');
};

describe('Solo "Clear local data"', () => {
  it('lists everything it removes before removing anything', () => {
    const sheet = openSheet();
    const listed = within(sheet).getAllByRole('listitem').map((item) => item.textContent ?? '');
    for (const thing of [/holdings/i, /watchlist/i, /plan for each holding/i, /trade log/i, /profile/i, /PIN/, /AI key/, /preferences/i]) {
      expect(listed.some((line) => thing.test(line)), String(thing)).toBe(true);
    }
    expect(within(sheet).getByText(/cannot be undone/i)).toBeTruthy();
    expect(lyraKeys()).toHaveLength(Object.keys(BOOK).length);
  });

  it('keeps the book when the reader cancels or presses Escape, and gives focus back to the button', () => {
    const sheet = openSheet();
    expect(document.activeElement).toBe(within(sheet).getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(lyraKeys()).toHaveLength(Object.keys(BOOK).length);

    fireEvent.click(screen.getByRole('button', { name: CLEAR_LOCAL_LABEL }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(lyraKeys()).toHaveLength(Object.keys(BOOK).length);
  });

  it('removes every Lyra key, and only those, on "Clear everything"', () => {
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Clear everything' }));
    expect(lyraKeys()).toEqual([]);
    expect(window.localStorage.getItem('someone-elses-key')).toBe('kept');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('offers "Download a copy" beside the button and inside the sheet', () => {
    render(<AccountSettings section="account" />);
    expect(screen.getAllByRole('button', { name: 'Download a copy' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: CLEAR_LOCAL_LABEL }));
    expect(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Download a copy' })).toBeTruthy();
  });

  it('saves one JSON file holding the book, without the PIN or the AI key', async () => {
    render(<AccountSettings section="account" />);
    fireEvent.click(screen.getByRole('button', { name: 'Download a copy' }));
    expect(saved).not.toBeNull();
    expect(saved!.name).toMatch(/^lyra-copy-\d{4}-\d{2}-\d{2}\.json$/);
    const text = await readText(saved!.blob);
    const copy = JSON.parse(text) as { data: Record<string, unknown> };
    for (const key of ['lyra.portfolio.holdings', 'lyra.watchlist.items', 'lyra.holding.plans', 'lyra.trades.logs', 'lyra.account.profile', 'lyra.preferences.v1']) {
      expect(copy.data[key], key).toEqual(BOOK[key]);
    }
    expect(text).not.toContain('a-pin-hash');
    expect(text).not.toContain('a-secret-key');
    expect(copy.data['someone-elses-key']).toBeUndefined();
    expect(screen.getByRole('status').textContent).toMatch(/Copy saved/);
    // Taking a copy removes nothing.
    expect(lyraKeys()).toHaveLength(Object.keys(BOOK).length);
  });
});
