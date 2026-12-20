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
    expect(within(rows).getAllByRole('button').map((row) => row.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('Your holdings and watchlist')]));
    fireEvent.click(within(rows).getByRole('button', { name: /Your holdings and watchlist/ }));
    const book = await screen.findByRole('dialog');
    expect(within(book).getByText('This device only')).toBeTruthy();
    expect(within(book).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/portfolio', '/watchlist', '/trades']);
    const take = screen.getByRole('region', { name: 'Take it or delete it' });
    const wipe = within(take).getByRole('link', { name: /^Wipe this device/ });
    expect(wipe.textContent).toContain('Everything here lives in this browser. You can wipe it from the settings page.');
    expect(wipe.getAttribute('href')).toBe('/account/data');
  });

  it('shows the real name and currency as a row whose sheet links to Profile', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Sam', baseCurrency: 'AUD', baseCurrencyChosen: true }));
    render(<KnowsView />);
    const row = await screen.findByRole('button', { name: /Name and currency/ });
    expect(row.textContent).toContain('Sam, AUD');
    fireEvent.click(row);
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('link', { name: /Edit name and currency/ }).getAttribute('href')).toBe('/account/profile');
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
