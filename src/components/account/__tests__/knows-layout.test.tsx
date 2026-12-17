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
    const book = (await screen.findByRole('heading', { name: 'Your holdings and watchlist' })).closest('section') as HTMLElement;
    expect(within(book).getByText('This device only')).toBeTruthy();
    expect(within(book).getAllByRole('list')).toHaveLength(1);
    expect(within(book).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/portfolio', '/watchlist', '/trades']);
    const take = screen.getByRole('region', { name: 'Take it or delete it' });
    expect([...within(take).getAllByRole('listitem')[0].children].map((line) => line.textContent)).toEqual([
      'Everything here lives in this browser.',
      'You can wipe it from the settings page.',
    ]);
    expect(within(take).getByRole('link', { name: 'Wipe this device' }).getAttribute('href')).toBe('/account/data');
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
