// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MadeChange } from '@/lib/changes/made';
import { OPEN_LAUNCHER_EVENT, type LauncherRequest } from '@/lib/launcher-events';
import { noteLocalChange } from '@/lib/local-changes';
import { addLocalWatchItem, loadLocalWatchlist } from '@/lib/local-watchlist';
import { ChangesView } from '../ChangesView';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const accounts = () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test-anon-key');
};

const words = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim();

const change = (over: Partial<MadeChange> = {}): MadeChange => ({
  id: 'c1', kind: 'add_watchlist', symbol: 'ADBE', at: new Date().toISOString(), shares: null, price: null, currency: null,
  state: 'done', why: null, target: 'w1', company: 'Adobe · Software', ...over,
});

describe('Changes Lyra made on Solo', () => {
  it('lists an add confirmed in Ask, under today, with the company', async () => {
    addLocalWatchItem({ symbol: 'ADBE' });
    noteLocalChange({ kind: 'add_watchlist', symbol: 'ADBE' });
    render(<ChangesView names={{ ADBE: 'Adobe · Software' }} />);

    const today = await screen.findByRole('region', { name: 'Today' });
    expect(within(today).getByText('Added ADBE to your watchlist')).toBeTruthy();
    expect(words(today)).toContain('Adobe · Software');
    expect(screen.getByText('1 this month')).toBeTruthy();
    expect(screen.getByText('Every change was confirmed by you first.')).toBeTruthy();
  });

  it('asks once, says what goes back, and then marks the change undone', async () => {
    addLocalWatchItem({ symbol: 'ADBE' });
    noteLocalChange({ kind: 'add_watchlist', symbol: 'ADBE' });
    render(<ChangesView />);

    fireEvent.click(await screen.findByRole('button', { name: 'Undo: Added ADBE to your watchlist' }));
    const sheet = screen.getByRole('dialog', { name: 'Undo this change?' });
    expect(words(sheet)).toContain('Added ADBE to your watchlist, today at');
    // One sentence to a line: each part is its own paragraph.
    expect(within(sheet).getByText('ADBE comes off your watchlist.').tagName).toBe('P');
    expect(within(sheet).getByText('Its price level and note go with it.').tagName).toBe('P');

    fireEvent.click(within(sheet).getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('ADBE is off your watchlist.')).toBeTruthy();
    expect(screen.getByText('Undone')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Undo:/ })).toBeNull();
    expect(loadLocalWatchlist()).toEqual([]);
  });

  it('changes nothing when the reader keeps it', async () => {
    addLocalWatchItem({ symbol: 'ADBE' });
    noteLocalChange({ kind: 'add_watchlist', symbol: 'ADBE' });
    render(<ChangesView />);

    fireEvent.click(await screen.findByRole('button', { name: 'Undo: Added ADBE to your watchlist' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['ADBE']);
  });

  it('says why a change can no longer be undone, with no Undo', async () => {
    noteLocalChange({ kind: 'add_watchlist', symbol: 'ADBE' });
    render(<ChangesView />);

    expect(await screen.findByText('ADBE is no longer on your watchlist.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
  });

  it('says Lyra has changed nothing, and opens Ask', async () => {
    const opened: string[] = [];
    const listen = (event: Event) => opened.push((event as CustomEvent<LauncherRequest>).detail.slot);
    window.addEventListener(OPEN_LAUNCHER_EVENT, listen);
    render(<ChangesView />);

    expect(await screen.findByText('Lyra has changed nothing.')).toBeTruthy();
    expect(screen.getByText('It only acts when you confirm.')).toBeTruthy();
    expect(screen.getByText('Changes you confirm in Ask are listed here.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ask Lyra' }));
    expect(opened).toEqual(['chat']);
    window.removeEventListener(OPEN_LAUNCHER_EVENT, listen);
  });
});

describe('Changes Lyra made with an account', () => {
  it("reads the reader's own changes and undoes one through the endpoint Ask uses", async () => {
    accounts();
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    let current = [change(), change({ id: 't1', kind: 'log_trade', symbol: 'NVDA', shares: 20, price: 120.2, currency: 'USD', target: 't1', company: null })];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : null });
      if (init?.method === 'DELETE') {
        current = current.map((row) => (row.id === 'c1' ? { ...row, state: 'undone' as const } : row));
        return new Response(JSON.stringify({ ok: true }));
      }
      return new Response(JSON.stringify({ ok: true, changes: current }));
    });
    render(<ChangesView />);

    expect(await screen.findByText('Logged: bought 20 NVDA at US$120.20')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo: Added ADBE to your watchlist' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Undo' }));

    expect(await screen.findByText('Undone')).toBeTruthy();
    expect(calls.find((call) => call.method === 'DELETE')).toEqual({ url: '/api/watchlist', method: 'DELETE', body: { id: 'w1', source: 'chat' } });
    expect(calls.filter((call) => call.url === '/api/account/changes')).toHaveLength(2);
  });

  it('says what went wrong when an undo is refused, and keeps the change', async () => {
    accounts();
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) =>
      init?.method === 'DELETE'
        ? new Response(JSON.stringify({ ok: false, error: 'Undo NVDA trades in reverse order - newest first.' }), { status: 400 })
        : new Response(JSON.stringify({ ok: true, changes: [change({ id: 't1', kind: 'log_trade', symbol: 'NVDA', shares: 20, price: 120.2, target: 't1' })] })));
    render(<ChangesView />);

    fireEvent.click(await screen.findByRole('button', { name: /^Undo: Logged/ }));
    // The trade log's own words: they never promise cash Lyra may not hold.
    expect(words(screen.getByRole('dialog'))).toContain('If you changed NVDA since this trade, only its 20 shares come off.');
    expect(words(screen.getByRole('dialog'))).toContain('Any saved cash it moved goes back.');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Undo NVDA trades in reverse order - newest first.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Undo: Logged/ })).toBeTruthy();
  });

  it('says only trades are listed while the account cannot list adds yet', async () => {
    accounts();
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, changes: [], addsListed: false })));
    render(<ChangesView />);

    expect(await screen.findByText('Lyra has logged no trades for you.')).toBeTruthy();
    expect(screen.getByText('Trades you confirm in Ask are listed here.')).toBeTruthy();
    expect(screen.queryByText('Lyra has changed nothing.')).toBeNull();
  });

  it('says Lyra has changed nothing once the account lists adds too', async () => {
    accounts();
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, changes: [], addsListed: true })));
    render(<ChangesView />);

    expect(await screen.findByText('Lyra has changed nothing.')).toBeTruthy();
    expect(screen.getByText('Changes you confirm in Ask are listed here.')).toBeTruthy();
  });

  it('asks a signed-out visitor to sign in', async () => {
    accounts();
    vi.stubGlobal('fetch', async () => new Response('{"ok":false}', { status: 401 }));
    render(<ChangesView />);

    expect(await screen.findByText('Sign in to see the changes Lyra made.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
  });

  it('says the list could not be read, instead of an empty list', async () => {
    accounts();
    vi.stubGlobal('fetch', async () => new Response('{"ok":false}', { status: 500 }));
    render(<ChangesView />);

    expect(words(await screen.findByRole('alert'))).toContain('Changes Lyra made: data unavailable');
    expect(screen.queryByText('Lyra has logged no trades for you.')).toBeNull();
    expect(screen.queryByText('Lyra has changed nothing.')).toBeNull();
  });
});
