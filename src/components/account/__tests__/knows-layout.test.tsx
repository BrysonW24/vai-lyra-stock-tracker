// @vitest-environment jsdom
/**
 * What Lyra knows, as account-knows-v3.html lays it out: how much Lyra holds and where it lives, then
 * four cards of rows, each row's few words under its name and its edit links under it, one quiet button
 * to Data and privacy, a foot line whose link says where each item lives, and a failed account read as
 * the kit's trouble notice.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { KnowsView } from '../KnowsView';
import { KnowsWhere } from '../KnowsWhere';
import { forgetOwner } from '@/lib/device-owner';
import { loadLocalRecent, saveLocalRecent } from '@/lib/recent-tickers';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

beforeEach(() => installMemoryStorage());
afterEach(() => {
  cleanup();
  document.cookie = 'sb-db-auth-token=; path=/; max-age=0';
  forgetOwner();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** The count, and how many blocks of the bar are filled (in the account) and outlined (on this device only). */
const count = async () => {
  const card = await screen.findByRole('region', { name: 'How much Lyra holds' });
  await vi.waitFor(() => expect(card.getAttribute('aria-busy')).toBe('false'));
  const blocks = Array.from(card.querySelectorAll('[data-held-bar] > span'));
  return { words: card.textContent, filled: blocks.filter((block) => block.classList.contains('bg-ink-2')).length, blocks: blocks.length };
};

describe('What Lyra knows layout', () => {
  it('on Solo counts only what this reader put there, all of it on this device', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Sam', baseCurrency: 'AUD', baseCurrencyChosen: true }));
    window.localStorage.setItem('lyra.account.ai', JSON.stringify({ mode: 'byo', provider: 'openai', model: '', apiKey: 'a-secret-key' }));
    render(<KnowsView />);
    expect(await count()).toEqual({ words: 'Lyra holds2 thingsIn your account 0 On this device only 2', filled: 0, blocks: 2 });
    // A name is not a setup answer, and quiet hours nobody chose are Lyra's default, not a fact about them.
    expect(screen.getByRole('button', { name: 'Setup answers' }).textContent).toContain('Not answered yet');
    expect(screen.getByRole('button', { name: 'How Lyra messages you' }).textContent).toContain('Not set');
  });

  it('a new person is told nothing is held, with one next step, and can still wipe the device', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    render(<KnowsView />);
    expect(await count()).toEqual({ words: 'Lyra holdsNothing yet', filled: 0, blocks: 1 });
    expect(screen.getByRole('link', { name: 'Answer the setup questions' }).getAttribute('href')).toBe('/onboarding?beat=profile&only=1');
    // This browser can hold what no row counts, such as a PIN or lesson progress.
    expect(screen.getByRole('link', { name: 'Wipe this device' }).getAttribute('href')).toBe('/account/data');
  });

  it('on Solo counts one opened stock as something Lyra noticed, and clears it for good', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    saveLocalRecent('KESTR', 'viewed');
    render(<KnowsView />);
    expect(await count()).toEqual({ words: 'Lyra holds1 thingIn your account 0 On this device only 1', filled: 0, blocks: 1 });
    const row = screen.getByRole('button', { name: 'What Lyra noticed' });
    expect(row.textContent).toContain('Kept');
    fireEvent.click(row);
    const sheet = within(await screen.findByRole('dialog'));
    expect(sheet.getByText('Names you opened or searched, kept')).toBeTruthy();
    fireEvent.click(sheet.getByRole('button', { name: 'Clear what was noticed' }));
    expect(loadLocalRecent()).toHaveLength(1);
    fireEvent.click(sheet.getByRole('button', { name: 'Yes' }));
    expect(await screen.findByText('Done.')).toBeTruthy();
    expect(loadLocalRecent()).toEqual([]);
    // Clearing leaves nothing behind that would count as a choice the reader made.
    expect(await count()).toEqual({ words: 'Lyra holdsNothing yet', filled: 0, blocks: 1 });
  });

  it('draws four cards in the drawn order, each row with its few words under its name and its links under it', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    render(<KnowsView />);
    const rows = await screen.findByRole('region', { name: 'Holdings and watchlist' });
    expect(screen.getAllByRole('region').map((card) => card.getAttribute('aria-label'))).toEqual([
      'How much Lyra holds',
      'Setup answers and name',
      'Holdings and watchlist',
      'Messages and what Lyra noticed',
      'Also kept',
    ]);
    // One row to the card, as drawn: its words under the name, a tap away from the detail.
    const row = within(rows).getByRole('button', { name: 'Holdings and watchlist' });
    expect(within(rows).getAllByRole('button')).toHaveLength(1);
    expect(document.getElementById(row.getAttribute('aria-describedby') ?? '')?.textContent).toBe('Nothing yet');
    fireEvent.click(row);
    const book = await screen.findByRole('dialog');
    expect(within(book).getByText('This device only')).toBeTruthy();
    // The edit links are on the list, one tap, not behind the sheet.
    expect(within(book).queryAllByRole('link')).toHaveLength(0);
    expect(within(rows).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Holdings', '/portfolio'],
      ['Watchlist', '/watchlist'],
      ['Trades', '/trades'],
    ]);
    const setup = screen.getByRole('region', { name: 'Setup answers and name' });
    expect(within(setup).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Setup answersNot answered yetAnswer', 'Name and currencyNot setEdit']);
    const messages = screen.getByRole('region', { name: 'Messages and what Lyra noticed' });
    expect(within(messages).getAllByRole('link').map((link) => link.textContent)).toEqual(['Message times', 'Alerts']);
  });

  it('ends on one quiet button to Data and privacy and a foot line that links to where each item lives', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Sam' }));
    render(<KnowsView />);
    await screen.findByRole('region', { name: 'Also kept' });
    // On Solo the button says what Data and privacy does for this reader: there is no account's copy.
    const wipe = screen.getByRole('link', { name: 'Wipe this device' });
    expect(wipe.getAttribute('href')).toBe('/account/data');
    expect(wipe.closest('section')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Take it or delete it' })).toBeNull();
    const where = screen.getByRole('link', { name: 'Where each item lives' });
    expect(where.getAttribute('href')).toBe('/account/knows/where');
    expect(where.closest('p')?.textContent).toBe('Kept on this device only. Where each item lives');
  });

  it('draws Your AI key as a row that opens nothing, with Change under it, and never the key itself', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    const first = render(<KnowsView />);
    const kept = await screen.findByRole('region', { name: 'Also kept' });
    const key = () => within(screen.getByRole('region', { name: 'Also kept' })).getAllByRole('listitem').find((item) => item.textContent?.startsWith('Your AI key')) as HTMLElement;
    expect(key().textContent).toBe('Your AI keyNone savedChange');
    expect(within(key()).getByRole('link', { name: 'Change' }).getAttribute('href')).toBe('/account/ai');
    expect(within(kept).queryByRole('button', { name: /AI key/ })).toBeNull();
    // Facts you told Lyra is the card's last row.
    expect(within(kept).getAllByRole('listitem').at(-1)?.textContent).toContain('Facts you told Lyra');
    first.unmount();
    window.localStorage.setItem('lyra.account.ai', JSON.stringify({ mode: 'byo', provider: 'openai', model: '', apiKey: 'a-secret-key' }));
    render(<KnowsView />);
    await screen.findByRole('region', { name: 'Also kept' });
    expect(key().textContent).toBe('Your AI keySaved on this deviceChange');
    expect(document.body.textContent).not.toContain('a-secret-key');
  });

  it('shows the real name and currency as a row with its Edit link', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Sam', baseCurrency: 'AUD', baseCurrencyChosen: true }));
    render(<KnowsView />);
    const rows = await screen.findByRole('region', { name: 'Setup answers and name' });
    await vi.waitFor(() => expect(rows.textContent).toContain('Sam, AUD'));
    expect(within(rows).getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe('/account/profile');
  });

  it('does not show an AUD nobody chose as the currency', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Sam', baseCurrency: 'AUD' }));
    render(<KnowsView />);
    const rows = await screen.findByRole('region', { name: 'Setup answers and name' });
    await vi.waitFor(() => expect(rows.textContent).toContain('Sam'));
    expect(rows.textContent).not.toContain('Sam, AUD');
  });

  it('keeps the facts Lyra holds as one row with a count, and opens them in a sheet', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    render(<KnowsView />);
    const row = await screen.findByRole('button', { name: /Facts you told Lyra/ });
    expect(row.textContent).toContain('Needs an account');
    fireEvent.click(row);
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText(/Memory needs an account/)).toBeTruthy();
  });

  it('shows a failed account read as a trouble notice that can try again', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 500 }));
    vi.stubGlobal('fetch', fetcher);
    render(<KnowsView />);
    expect((await screen.findByRole('alert')).textContent?.replace(/\s+/g, ' ')).toBe('What Lyra holds could not be read. Nothing was changed.');
    expect(screen.queryByRole('region', { name: 'How much Lyra holds' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(fetcher.mock.calls.length).toBeGreaterThan(1);
    expect(screen.getByRole('link', { name: 'Download or delete' }).getAttribute('href')).toBe('/account/data');
  });
});

describe('What Lyra knows, signed in', () => {
  const account = (noticed: { facts: { label: string; value: string }[]; actions?: object[] }) => async (url: string) =>
    String(url).includes('/api/account/knows')
      ? Response.json({
          ok: true,
          sections: [
            { id: 'noticed', title: 'What Lyra noticed', home: 'account', state: 'ok', empty: '', links: [], facts: noticed.facts, actions: noticed.actions ?? [] },
          ],
        })
      : Response.json({ ok: true, facts: [] });

  const open = async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    return render(<KnowsView />);
  };

  it('opens Data and privacy from Download or delete, where both are, and says where things are kept', async () => {
    vi.stubGlobal('fetch', vi.fn(account({ facts: [{ label: 'Company sizes you ticked', value: 'Large' }] })));
    const { container } = await open();
    const row = await screen.findByRole('link', { name: 'Download or delete' });
    expect(row.getAttribute('href')).toBe('/account/data');
    expect(container.querySelector('a[href="/api/account/export"]')).toBeNull();
    // The foot is one line; that the AI key stays on this device is behind its link, item by item.
    expect(screen.getByRole('link', { name: 'Where each item lives' }).closest('p')?.textContent).toBe('Kept in your account, private to you. Where each item lives');
    expect(container.textContent).not.toContain('Your AI key stays on this device.');
  });

  it('reads Nothing yet for What Lyra noticed when only the on/off fact is there, and Kept once something is', async () => {
    vi.stubGlobal('fetch', vi.fn(account({ facts: [{ label: 'Keeping what you open and ask', value: 'on' }] })));
    const first = await open();
    const rowOf = () => screen.getByRole('button', { name: /What Lyra noticed/ }).textContent ?? '';
    await vi.waitFor(() => expect(rowOf()).toContain('Nothing yet'));
    first.unmount();
    vi.stubGlobal('fetch', vi.fn(account({
      facts: [{ label: 'Keeping what you open and ask', value: 'on' }, { label: 'Things you opened, kept', value: '3' }],
      actions: [{ item: 'noticed', label: 'Clear what was noticed', confirm: 'Sure?' }],
    })));
    await open();
    await vi.waitFor(() => expect(rowOf()).toContain('Kept'));
  });

  const sectionsFetch = (sections: object[]) => vi.fn(async (url: string) =>
    String(url).includes('/api/account/knows') ? Response.json({ ok: true, sections }) : Response.json({ ok: true, facts: [] }));
  const section = (id: string, title: string, facts: { label: string; value: string }[], extra: object = {}) =>
    ({ id, title, home: 'account', state: 'ok', empty: '', links: [], facts, actions: [], ...extra });
  const rowText = async (name: RegExp) => (await screen.findByRole('button', { name })).textContent ?? '';

  it('takes Name and currency from the account, not this browser, and draws it as a plain row with Edit', async () => {
    vi.stubGlobal('fetch', sectionsFetch([section('setup', 'Setup answers', [{ label: 'Name', value: 'Sam' }, { label: 'Currency', value: 'GBP' }])]));
    await open();
    const rows = await screen.findByRole('region', { name: 'Setup answers and name' });
    await vi.waitFor(() => expect(rows.textContent).toContain('Sam, GBP'));
    expect(within(rows).queryByRole('button', { name: /Name and currency/ })).toBeNull();
    expect(within(rows).getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe('/account/profile');
  });

  it('counts what is in the account and what is on this device, a filled block and an outlined one', async () => {
    // Signed in, this browser keeps the reader's own AI key under their account.
    document.cookie = `sb-db-auth-token=base64-${Buffer.from(JSON.stringify({ user: { id: 'u1', email: 'u1@example.test' } })).toString('base64url')}; path=/`;
    forgetOwner();
    window.localStorage.setItem('lyra.account.ai:u1', JSON.stringify({ mode: 'byo', provider: 'openai', model: '', apiKey: 'a-secret-key' }));
    const facts = [{ id: '1', fact: 'You hold for five years', source: 'chat', createdAt: '2026-12-01T00:00:00Z', expiresAt: null }];
    const sections = [
      section('setup', 'Setup answers', [{ label: 'Name', value: 'Sam' }, { label: 'Currency', value: 'AUD' }]),
      section('book', 'Holdings and watchlist', [{ label: 'Holdings', value: '3' }, { label: 'Names you watch', value: '5' }]),
      section('messages', 'How Lyra messages you', [{ label: 'Channels', value: 'none connected' }, { label: 'Quiet hours', value: '22:00 to 07:00' }, { label: 'Time zone', value: 'Australia/Sydney' }]),
      section('noticed', 'What Lyra noticed', [{ label: 'Keeping what you open and ask', value: 'on' }]),
    ];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('/api/account/knows') ? Response.json({ ok: true, sections }) : Response.json({ ok: true, ready: true, facts }))));
    await open();
    expect(await count()).toEqual({ words: 'Lyra holds5 thingsIn your account 4 On this device only 1', filled: 4, blocks: 5 });
    // The facts open in a sheet, each with its own Forget.
    fireEvent.click(screen.getByRole('button', { name: 'Facts you told Lyra' }));
    const sheet = await screen.findByRole('dialog');
    expect(await within(sheet).findByRole('button', { name: 'Forget: You hold for five years' })).toBeTruthy();
    expect(within(sheet).getByText('Lyra uses these when it answers you.')).toBeTruthy();
  });

  it('says At least when a row could not be read, and never calls that nothing', async () => {
    vi.stubGlobal('fetch', sectionsFetch([
      section('book', 'Holdings and watchlist', [], { state: 'unavailable' }),
      section('setup', 'Setup answers', [{ label: 'Name', value: 'Sam' }]),
    ]));
    const first = await open();
    expect((await count()).words).toContain('At least 1 thing');
    first.unmount();
    vi.stubGlobal('fetch', sectionsFetch([section('book', 'Holdings and watchlist', [], { state: 'unavailable' })]));
    await open();
    expect((await count()).words).toBe('Lyra holdsData unavailable');
    expect(screen.queryByRole('link', { name: 'Answer the setup questions' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Download or delete' })).toBeTruthy();
  });

  it('draws the links the list does not, in the row\'s sheet', async () => {
    vi.stubGlobal('fetch', sectionsFetch([
      section('noticed', 'What Lyra noticed', [{ label: 'Keeping what you open and ask', value: 'on' }], { links: [{ href: '/twin', label: 'What it adds up to' }] }),
      section('records', 'Also kept about you', [{ label: 'Findings', value: '2 kept, shown on Findings' }], { links: [{ href: '/findings', label: 'Findings' }] }),
    ]));
    await open();
    fireEvent.click(await screen.findByRole('button', { name: /What Lyra noticed/ }));
    expect(within(await screen.findByRole('dialog')).getByRole('link', { name: 'What it adds up to' }).getAttribute('href')).toBe('/twin');
    cleanup();
    vi.stubGlobal('fetch', sectionsFetch([section('records', 'Also kept about you', [{ label: 'Findings', value: '2 kept, shown on Findings' }], { links: [{ href: '/findings', label: 'Findings' }] })]));
    await open();
    fireEvent.click(await screen.findByRole('button', { name: /Also kept about you/ }));
    expect(within(await screen.findByRole('dialog')).getByRole('link', { name: 'Findings' }).getAttribute('href')).toBe('/findings');
  });

  it.each([
    ['Kept', [{ label: 'Findings', value: '2 kept, shown on Findings' }, { label: 'Telegram circle', value: 'data unavailable' }]],
    ['Data unavailable', [{ label: 'Telegram circle', value: 'data unavailable' }]],
    ['Nothing yet', []],
  ])('says %s for Also kept about you, never a count', async (word, facts) => {
    vi.stubGlobal('fetch', sectionsFetch([section('records', 'Also kept about you', facts)]));
    await open();
    const text = await rowText(/Also kept about you/);
    expect(text).toContain(word);
    expect(text).not.toMatch(/\d+ kept/);
  });

  it('reads Kept for What Lyra noticed when only company sizes are ticked', async () => {
    vi.stubGlobal('fetch', sectionsFetch([section('noticed', 'What Lyra noticed', [{ label: 'Company sizes you ticked', value: 'Large' }, { label: 'Keeping what you open and ask', value: 'off' }])]));
    await open();
    expect(await rowText(/What Lyra noticed/)).toContain('Kept');
  });
});

describe('Where each item lives', () => {
  const places = () => within(screen.getByRole('region', { name: 'Where each item lives' })).getAllByRole('listitem').map((item) => item.textContent);

  it('on Solo names this device for every item, and goes back to What Lyra knows', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    render(<KnowsWhere />);
    await screen.findByRole('region', { name: 'Where each item lives' });
    expect(places()).toEqual(expect.arrayContaining(['Setup answersThis device only', 'Holdings and watchlistThis device only', 'Your AI keyThis device only']));
    expect(places().at(-1)).toBe('Facts you told LyraNeeds an account');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/account/knows');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Where each item lives');
  });

  it('signed in names the account for what it holds and this device for the AI key', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, sections: [{ id: 'setup', title: 'Setup answers', home: 'account', state: 'ok', empty: '', links: [], facts: [], actions: [] }] })));
    render(<KnowsWhere />);
    await screen.findByRole('region', { name: 'Where each item lives' });
    expect(places()).toEqual(['Setup answersYour account', 'Your AI keyThis device only', 'Facts you told LyraYour account']);
  });

  it('shows a failed account read as a trouble notice that can try again', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 500 }));
    vi.stubGlobal('fetch', fetcher);
    render(<KnowsWhere />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Your account: data\s+unavailable/);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(fetcher.mock.calls.length).toBeGreaterThan(1);
  });
});
