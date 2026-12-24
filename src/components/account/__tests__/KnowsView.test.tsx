// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { KnowsView } from '../KnowsView';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

const store = new Map<string, string>();

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
  store.clear();
  Object.defineProperty(window, 'localStorage', {
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
    },
    configurable: true,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('what Lyra knows, in Solo', () => {
  it('says what is on this device, asks before clearing, and keeps setup marked done', async () => {
    store.set(
      'lyra.onboarding.summary',
      JSON.stringify({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, riskComfort: 'balanced' }),
    );
    render(<KnowsView />);
    // One row a thing Lyra holds, each saying a few words; the detail is one tap deeper.
    expect(await screen.findByText('None saved')).toBeTruthy();
    // The facts are one row; its sheet says why there are none.
    fireEvent.click(screen.getByRole('button', { name: /Facts you told Lyra/ }));
    expect(await screen.findByText(/Memory needs an account/)).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('balanced')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Setup answers/ }));
    expect(await screen.findByText('balanced')).toBeTruthy();
    // Wiping happens on the data screen, not on the account list.
    expect(screen.getByRole('link', { name: 'Wipe this device' }).getAttribute('href')).toBe('/account/data');
    fireEvent.click(screen.getByRole('button', { name: 'Clear my answers' }));
    expect(screen.getByText('balanced')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(await screen.findByText('Done.')).toBeTruthy();
    expect(screen.queryByText('balanced')).toBeNull();
    expect(JSON.parse(store.get('lyra.onboarding.summary')!)).toMatchObject({ onboarded: true });
  });
});

describe('what Lyra knows, signed out on the account site', () => {
  it('says to sign in and offers nothing to download', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false }), { status: 401 }));
    const { container } = render(<KnowsView />);
    fireEvent.click(await screen.findByRole('button', { name: /Facts you told Lyra/ }));
    expect(await screen.findByText('Sign in to see the facts you told Lyra.')).toBeTruthy();
    // Signed out there is no account's copy to take: the button under the cards signs in.
    expect(screen.getAllByRole('link', { name: 'Sign in' }).map((link) => link.getAttribute('href'))).toEqual(['/auth/login']);
    expect(container.textContent).not.toContain('Solo');
    expect(container.querySelector('a[href="/api/account/export"]')).toBeNull();
    expect(container.textContent).toContain('Kept on this device only.');
    vi.unstubAllGlobals();
  });
});
