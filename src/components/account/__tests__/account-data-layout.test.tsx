// @vitest-environment jsdom
/**
 * Data and privacy as account-data-v3.html draws it: the title alone, three picture tiles (Your data),
 * then two cards (Suggestions, Remove) with the delete of what was kept as a button between them, and one foot line
 * whose link opens the full privacy words, kept whole, on their own page.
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
/** A row's muted line, as a screen reader is given it. */
const saidWith = (row: HTMLElement) => document.getElementById(row.getAttribute('aria-describedby') ?? '')?.textContent;
const after = (first: Element, second: Element) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('Data and privacy layout', () => {
  it('on Solo: a change this browser did not keep is said at the top, with no word about a connection', async () => {
    configured = false;
    await page();
    // From here the browser refuses every change, as a locked-down or full one does. Reads still answer.
    const working = window.localStorage;
    const refuse = () => {
      throw new Error('refused');
    };
    Object.defineProperty(window, 'localStorage', { value: { ...working, getItem: working.getItem, key: working.key, length: 0, setItem: refuse, removeItem: refuse, clear: refuse }, configurable: true });
    fireEvent.click(screen.getByRole('switch', { name: 'Keep the tickers I open and search' }));
    const notice = await screen.findByRole('alert');
    expect(notice.textContent).toContain('Not saved');
    expect(notice.textContent).toContain('This browser did not keep the change.');
    expect(notice.textContent).not.toMatch(/connection/i);
    expect(screen.getByRole('switch', { name: 'Keep the tickers I open and search' }).getAttribute('aria-checked')).toBe('true');
  });

  it('on Solo: the title alone, then the three tiles and the two cards in order', async () => {
    configured = false;
    await page();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Data and privacy');
    // No line under the title, as drawn: where the book lives is on the Clear this device row.
    expect(screen.queryByText('Your Solo book lives only in this browser.')).toBeNull();
    expect(screen.queryByText(/research software, not a broker/)).toBeNull();
    expect(cards()).toEqual(['Your data', 'Suggestions', 'Remove']);
    const yours = screen.getByRole('region', { name: 'Your data' });
    expect(within(yours).getByRole('link', { name: 'What Lyra knows' }).getAttribute('href')).toBe('/account/knows');
    expect(within(yours).getByRole('link', { name: 'Stored data' }).getAttribute('href')).toBe('/data');
    expect(within(yours).getByRole('button', { name: 'Download a copy' })).toBeTruthy();
    // Each tile says the one word for what it does, over where it goes.
    expect(within(yours).getAllByText(/^(See|Browse|Take)$/).map((word) => word.textContent)).toEqual(['See', 'Browse', 'Take']);
    const remove = screen.getByRole('region', { name: 'Remove' });
    expect(within(remove).getAllByRole('listitem')).toHaveLength(1);
    expect(saidWith(within(remove).getByRole('button', { name: 'Clear this device' }))).toBe('Removes everything Lyra keeps here');
  });

  it('on Solo ends on one line: "Kept on this device only." and the link to how Lyra handles your data', async () => {
    configured = false;
    await page();
    const link = screen.getByRole('link', { name: 'How Lyra handles your data' });
    expect(link.getAttribute('href')).toBe('/account/data/handling');
    expect(link.closest('p')?.textContent).toBe('Kept on this device only. How Lyra handles your data');
    // The long words are one tap deeper, and the foot makes no "never sold" promise.
    expect(document.querySelector('details')).toBeNull();
    expect(document.body.textContent).not.toContain('Solo keeps your profile');
    expect(document.body.textContent).not.toMatch(/never sold/i);
  });

  it('keeps the activity switch in its card and says what switching off does when it is switched off', async () => {
    configured = false;
    await page();
    const suggestions = screen.getByRole('region', { name: 'Suggestions' });
    expect(within(suggestions).getAllByRole('listitem')).toHaveLength(1);
    expect(suggestions.textContent).toContain('Kept in this browser, to make suggestions.');
    expect(screen.queryByRole('status')).toBeNull();
    const { localRecentOn } = await import('@/lib/recent-tickers');
    expect(localRecentOn()).toBe(true);
    fireEvent.click(within(suggestions).getByRole('switch', { name: 'Keep the tickers I open and search' }));
    expect(localRecentOn()).toBe(false);
    expect(screen.getByRole('status').textContent).toBe('New keeping has stopped. What is already kept stays until you delete it.');
    // Switching it back on needs no note.
    fireEvent.click(within(suggestions).getByRole('switch', { name: 'Keep the tickers I open and search' }));
    expect(localRecentOn()).toBe(true);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('draws the delete of what was kept as its own button between Suggestions and Remove, still asking twice', async () => {
    configured = false;
    await page();
    const { saveLocalRecent, loadLocalRecent: readLocalRecent } = await import('@/lib/recent-tickers');
    saveLocalRecent('KESTR', 'viewed');
    expect(readLocalRecent()).toHaveLength(1);
    const erase = screen.getByRole('button', { name: 'Delete what was kept' });
    expect(erase.closest('section')).toBeNull();
    expect(after(screen.getByRole('region', { name: 'Suggestions' }), erase)).toBe(true);
    expect(after(erase, screen.getByRole('region', { name: 'Remove' }))).toBe(true);
    fireEvent.click(erase);
    // One tap deletes nothing.
    expect(readLocalRecent()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Tap again to delete it' }));
    expect(readLocalRecent()).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toBe('Deleted.');
    expect(screen.getByRole('button', { name: 'Delete what was kept' })).toBeTruthy();
  });

  it('on Solo keeps the warning to copy the book first in the sheet Clear this device opens', async () => {
    configured = false;
    await page();
    fireEvent.click(screen.getByRole('button', { name: 'Clear this device' }));
    const sheet = within(screen.getByRole('alertdialog'));
    expect(sheet.getByRole('heading', { name: 'Clear this device?' })).toBeTruthy();
    expect(sheet.getByText('Download a copy first if you may want it back.')).toBeTruthy();
    expect(sheet.getByText('This cannot be undone. There is no other copy unless you download one first.')).toBeTruthy();
    expect(sheet.getByRole('button', { name: 'Download a copy' })).toBeTruthy();
  });

  it('signed out: no Suggestions card or delete, and the clear says only this browser is touched', async () => {
    configured = true;
    session = null;
    await page();
    expect(cards()).toEqual(['Your data', 'Remove']);
    expect(screen.queryByRole('button', { name: 'Delete what was kept' })).toBeNull();
    const remove = screen.getByRole('region', { name: 'Remove' });
    expect(saidWith(within(remove).getByRole('button', { name: 'Clear this device' }))).toBe('Only what this browser keeps is removed');
    expect(within(remove).queryByRole('button', { name: 'Delete my account' })).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Your data' })).queryByText('Download a copy')).toBeNull();
  });

  it('holds outlines until it is known whether anyone is signed in, never a clear button that may be wrong', async () => {
    configured = true;
    session = { user: { id: 'u1' } };
    const { AccountSettings } = await import('@/components/AccountSettings');
    render(<AccountSettings section="data" />);
    expect(screen.getByRole('status', { name: 'Loading data and privacy' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear this device' })).toBeNull();
    expect(await screen.findByRole('button', { name: 'Clear this device' })).toBeTruthy();
    expect(screen.queryByRole('status', { name: 'Loading data and privacy' })).toBeNull();
  });

  it('says a change did not save, leaves the switch where it was, and tries the same change again', async () => {
    configured = true;
    session = { user: { id: 'u1' } };
    let up = false;
    const posts: unknown[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: { method?: string; body?: string }) => {
      if (init?.method !== 'POST') return Response.json({ ok: true, on: true });
      posts.push(JSON.parse(init.body ?? '{}'));
      return new Response('{}', { status: up ? 200 : 500 });
    }));
    await page();
    const toggle = () => screen.getByRole('switch', { name: 'Keep what I open, search and ask' });
    fireEvent.click(toggle());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent?.replace(/\s+/g, ' ')).toBe('Not saved Check your connection and try again.');
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('link', { name: 'How Lyra handles your data' }).closest('p')?.textContent).toBe('Nothing was changed. How Lyra handles your data');
    up = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await vi.waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('false'));
    expect(posts).toEqual([{ on: false }, { on: false }]);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('never draws a switch it could not read: the row says so and reads again', async () => {
    configured = true;
    session = { user: { id: 'u1' } };
    let up = false;
    vi.stubGlobal('fetch', vi.fn(async () => (up ? Response.json({ ok: true, on: false }) : new Response('{"ok":false}', { status: 500 }))));
    await page();
    const suggestions = await screen.findByRole('region', { name: 'Suggestions' });
    expect(await within(suggestions).findByText('This setting could not be read just now.')).toBeTruthy();
    expect(within(suggestions).queryByRole('switch')).toBeNull();
    up = true;
    fireEvent.click(within(suggestions).getByRole('button', { name: 'Try again' }));
    expect((await within(suggestions).findByRole('switch')).getAttribute('aria-checked')).toBe('false');
    // Off is a state, not a passing note: the two lines are there for as long as it is off.
    expect(within(suggestions).getByRole('status').textContent).toBe('New keeping has stopped. What is already kept stays until you delete it.');
  });

  it('signed in: the account copy under the drawn name, and Delete my account in Remove', async () => {
    configured = true;
    session = { user: { id: 'u1' } };
    await page();
    const remove = await screen.findByRole('region', { name: 'Remove' });
    expect(await within(remove).findByRole('button', { name: 'Delete my account' })).toBeTruthy();
    expect(saidWith(within(remove).getByRole('button', { name: 'Clear this device' }))).toBe('Your account is not touched');
    expect(within(screen.getByRole('region', { name: 'Your data' })).getByRole('link', { name: 'Download a copy' }).getAttribute('href')).toBe('/api/account/export');
    expect(within(screen.getByRole('region', { name: 'Suggestions' })).getByRole('switch', { name: 'Keep what I open, search and ask' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How Lyra handles your data' }).closest('p')?.textContent).toBe('Private to you. How Lyra handles your data');
  });
});

describe('How Lyra handles your data, on its own page', () => {
  async function words() {
    const { DataHandling, dataHandlingWords } = await import('@/components/account/DataHandling');
    render(<DataHandling />);
    return { card: screen.getByRole('region', { name: 'How Lyra handles your data' }), dataHandlingWords };
  }

  it('on Solo keeps the words whole and goes back to Data and privacy', async () => {
    configured = false;
    const { card, dataHandlingWords } = await words();
    // Every word of the statement, in order, and one sentence to a line.
    expect(card.textContent).toBe(dataHandlingWords(true).join(' '));
    expect(within(card).getByText('It has no account or cloud copy.').textContent).toBe('It has no account or cloud copy.');
    expect(card.textContent).toContain('Solo keeps your profile, preferences, board layout, watchlist, portfolio, trade log and any AI key in this browser.');
    expect(card.textContent).toContain('and it is never stored.');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('How Lyra handles your data');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/account/data');
    // Solo has no account for anyone to read, and its own words say what is sent.
    expect(screen.queryByRole('link', { name: 'Privacy policy' })).toBeNull();
    expect(document.body.textContent).not.toContain('The people who run Lyra');
  });

  it('with accounts says under the card who else can read it, with the way to the privacy policy', async () => {
    configured = true;
    await words();
    const link = screen.getByRole('link', { name: 'Privacy policy' });
    expect(link.getAttribute('href')).toBe('/privacy');
    expect(link.closest('p')?.textContent).toBe(
      'The people who run Lyra can read some of your data to run the service. Some of it goes to an AI service when one writes for you, as in Ask, your brief or your Telegram read. Privacy policy',
    );
  });

  it('with accounts keeps the account words whole', async () => {
    configured = true;
    const { card, dataHandlingWords } = await words();
    expect(card.textContent).toBe(dataHandlingWords(false).join(' '));
    // The same promise as Data and privacy's foot, and no "never sold".
    expect(within(card).getByText('Private to you.').textContent).toBe('Private to you.');
    expect(document.body.textContent).not.toMatch(/never sold/i);
    expect(within(card).getByText('On this device, Lyra keeps your profile, preferences, board layout and any AI key in local storage.')).toBeTruthy();
    expect(card.textContent).toContain('When you are signed in, your profile, settings, watchlist and paper-trade history are also saved to your private Lyra account');
  });
});
