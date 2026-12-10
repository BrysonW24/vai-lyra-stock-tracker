// @vitest-environment jsdom
/**
 * Board row 459. In Solo the book lives only in this browser, so "Clear local data" must say
 * everything it removes before it removes it, and offer one file of the book first.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountSettings } from '@/components/AccountSettings';
import { CLEAR_LOCAL_LABEL, LOCAL_COPY_LEAVES_OUT, buildLocalCopy } from '@/lib/account';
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
  'lyra.account.notifications': { telegramEnabled: true, telegramChatId: '12345', whatsappPhone: '', slackWebhook: 'https://hooks.slack.com/a-slack-link' },
  'lyra.preferences.v1': { density: 'compact' },
};

/** The participant key for voting and posting (src/lib/community.ts KEY_STORAGE). */
const COMMUNITY_KEY = 'lyra:community-key';
/** Everything the fixture puts under a Lyra name. */
const STORED = Object.keys(BOOK).length + 1;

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
  // Stored as plain text, the way community.ts stores it.
  window.localStorage.setItem(COMMUNITY_KEY, 'a-community-key');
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
    expect(lyraKeys()).toHaveLength(STORED);
  });

  it('keeps the book when the reader cancels or presses Escape, and gives focus back to the button', () => {
    const sheet = openSheet();
    expect(document.activeElement).toBe(within(sheet).getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(lyraKeys()).toHaveLength(STORED);

    fireEvent.click(screen.getByRole('button', { name: CLEAR_LOCAL_LABEL }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(lyraKeys()).toHaveLength(STORED);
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
    expect(text).not.toContain('a-slack-link');
    expect(text).not.toContain('a-community-key');
    expect(copy.data[COMMUNITY_KEY]).toBeUndefined();
    expect(copy.data['lyra.account.ai']).toEqual({ mode: 'byo', provider: 'openai', model: '' });
    expect(copy.data['lyra.account.notifications']).toEqual({ telegramEnabled: true, telegramChatId: '12345', whatsappPhone: '' });
    expect(copy.data['someone-elses-key']).toBeUndefined();
    expect(screen.getByRole('status').textContent).toMatch(/Copy saved/);
    // Taking a copy removes nothing.
    expect(lyraKeys()).toHaveLength(STORED);
  });

  it('leaves out of the copy any key or field nobody has named, so a new secret is out by default', () => {
    window.localStorage.setItem('lyra.future.token', 'a-future-secret');
    window.localStorage.setItem('lyra:another-key', JSON.stringify({ secret: 'another-future-secret' }));
    window.localStorage.setItem('lyra.account.ai', JSON.stringify({ mode: 'byo', provider: 'openai', apiKey: 'a-secret-key', model: '', refreshToken: 'a-new-field-secret' }));
    const copy = buildLocalCopy(window.localStorage, new Date('2026-12-11T00:00:00Z'));
    const text = JSON.stringify(copy);
    for (const secret of ['a-future-secret', 'another-future-secret', 'a-new-field-secret', 'a-secret-key', 'a-community-key', 'a-pin-hash', 'a-slack-link']) {
      expect(text, secret).not.toContain(secret);
    }
    expect(Object.keys(copy.data).sort()).toEqual(
      ['lyra.account.ai', 'lyra.account.notifications', 'lyra.account.profile', 'lyra.holding.plans', 'lyra.portfolio.holdings', 'lyra.preferences.v1', 'lyra.trades.logs', 'lyra.watchlist.items'],
    );
  });

  it('names the community voting key in the list, says the copy leaves it out, and removes it on a clear', () => {
    const sheet = openSheet();
    expect(sheet.textContent).toContain('Your community voting key');
    expect(sheet.textContent).toContain(LOCAL_COPY_LEAVES_OUT);
    expect(LOCAL_COPY_LEAVES_OUT).toContain('community voting key');
    expect(window.localStorage.getItem(COMMUNITY_KEY)).toBe('a-community-key');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Clear everything' }));
    expect(window.localStorage.getItem(COMMUNITY_KEY)).toBeNull();
  });
});
