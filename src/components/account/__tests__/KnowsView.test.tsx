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
    expect(await screen.findByText('balanced')).toBeTruthy();
    expect(screen.getByText('No AI key of your own is saved.')).toBeTruthy();
    expect(screen.getByText(/Memory needs an account/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear my answers' }));
    expect(screen.getByText('balanced')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(await screen.findByText('Done.')).toBeTruthy();
    expect(screen.queryByText('balanced')).toBeNull();
    expect(JSON.parse(store.get('lyra.onboarding.summary')!)).toMatchObject({ onboarded: true });
  });
});
