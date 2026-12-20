// @vitest-environment jsdom
/**
 * What Lyra knows, as account-knows.html lays it out: each section a card of rows with its edit links
 * as rows, the take-or-delete card as rows, and a failed account read as the kit's trouble notice.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { KnowsView } from '../KnowsView';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

beforeEach(() => installMemoryStorage());
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('What Lyra knows layout', () => {
  it('draws each section as one list with its links as rows, and the wipe as a row', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    render(<KnowsView />);
    const rows = (await screen.findByRole('region', { name: 'What Lyra holds' }));
    expect(within(rows).getAllByRole('button').map((row) => row.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('Holdings and watchlist')]));
    fireEvent.click(within(rows).getByRole('button', { name: /Holdings and watchlist/ }));
    const book = await screen.findByRole('dialog');
    expect(within(book).getByText('This device only')).toBeTruthy();
    // The edit links are on the list, one tap, not behind the sheet.
    expect(within(book).queryAllByRole('link')).toHaveLength(0);
    expect(within(rows).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(expect.arrayContaining(['/portfolio', '/watchlist', '/trades']));
    expect(within(rows).getByRole('link', { name: 'Holdings' })).toBeTruthy();
    const take = screen.getByRole('region', { name: 'Take it or delete it' });
    const wipe = within(take).getByRole('link', { name: /^Wipe this device/ });
    expect(wipe.textContent).toContain('Everything here lives in this browser. You can wipe it from Data and privacy.');
    expect(wipe.getAttribute('href')).toBe('/account/data');
  });

  it('shows the real name and currency as a row with its Edit link', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Sam', baseCurrency: 'AUD', baseCurrencyChosen: true }));
    render(<KnowsView />);
    const rows = await screen.findByRole('region', { name: 'What Lyra holds' });
    await vi.waitFor(() => expect(rows.textContent).toContain('Sam, AUD'));
    expect(within(rows).getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe('/account/profile');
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
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Your account: data\s+unavailable/);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(fetcher.mock.calls.length).toBeGreaterThan(1);
    expect(screen.getByRole('region', { name: 'Take it or delete it' })).toBeTruthy();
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
    vi.stubGlobal('fetch', vi.fn(account({ facts: [] })));
    const { container } = await open();
    const row = await screen.findByRole('link', { name: /^Download or delete/ });
    expect(row.getAttribute('href')).toBe('/account/data');
    expect(container.querySelector('a[href="/api/account/export"]')).toBeNull();
    expect(container.textContent).toContain('Kept in your account, private to you. Your AI key stays on this device.');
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
});
