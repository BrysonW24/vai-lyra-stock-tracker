// @vitest-environment jsdom
/**
 * What Lyra knows at phone width: the one-word links on the list ("Edit", "Alerts", "Trades") are
 * narrower than a thumb, so each carries the 44px floor on its width as well as its height.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { KnowsView } from '../KnowsView';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

beforeEach(() => installMemoryStorage());
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('What Lyra knows: links a thumb can hit', () => {
  it('gives every link on the list a 44px floor both ways', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Sam', baseCurrency: 'AUD', baseCurrencyChosen: true }));
    render(<KnowsView />);
    // The list is four cards now (account-knows.html); the floor holds for every link in every one of them.
    const first = await screen.findByRole('region', { name: 'Setup answers and name' });
    await vi.waitFor(() => expect(within(first).getByRole('link', { name: 'Edit' })).toBeTruthy());
    const links = screen.getAllByRole('region').flatMap((card) => within(card).queryAllByRole('link'));
    expect(links.map((link) => link.textContent)).toEqual(expect.arrayContaining(['Answer', 'Edit', 'Holdings', 'Watchlist', 'Trades', 'Message times', 'Alerts', 'Change']));
    for (const link of links) {
      const floors = link.className.split(/\s+/);
      expect(floors, link.textContent ?? '').toContain('min-h-11');
      expect(floors, link.textContent ?? '').toContain('min-w-11');
    }
  });
});
