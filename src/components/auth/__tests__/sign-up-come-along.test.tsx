// @vitest-environment jsdom
/**
 * look-around-v3.html, frame 7: the sign-up form says what comes along. A visitor who kept holdings or
 * watched names on this device while looking around is told they move to the account. Nobody else is
 * promised anything, and signing in promises nothing.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { signUp: vi.fn(), signInWithPassword: vi.fn(), getSession: async () => ({ data: { session: null } }) } }),
}));

import { AuthForm } from '@/components/auth/AuthForm';
import { comeAlongWords } from '@/lib/come-along';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import { saveLocalWatchlist } from '@/lib/local-watchlist';

const held = (symbol: string) => ({ symbol, quantity: 10, averageBuyPrice: 40, purchaseDate: '2026-11-03' });
const FOUR = ['CBA.AX', 'WES.AX', 'TLS.AX', 'WDS.AX'].map(held);
/** The notice's words. The kit sets a headline and its lines apart with a space that is not always a plain one. */
const notice = () => screen.queryByRole('status')?.textContent?.replace(/\s+/g, ' ') ?? null;

beforeEach(() => installMemoryStorage());
afterEach(() => cleanup());

describe('sign up after a look around', () => {
  it('says the holdings and the watched names kept on this device come along', async () => {
    saveLocalHoldings(FOUR);
    saveLocalWatchlist([{ symbol: 'NVDA' }, { symbol: 'BHP.AX' }]);
    render(<AuthForm mode="signup" />);
    expect(await screen.findByText('Your 4 holdings come along')).toBeTruthy();
    expect(notice()).toBe('Your 4 holdings come along So do the 2 names you watch. They move to your account when you sign in.');
    // The form is the same form under it.
    expect(screen.getByLabelText('First name')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create account' })).toBeTruthy();
  });

  it('promises nothing to someone who kept nothing here', async () => {
    render(<AuthForm mode="signup" />);
    await screen.findByLabelText('Email');
    expect(notice()).toBeNull();
    expect(document.body.textContent).not.toContain('come along');
  });

  it('promises nothing on the sign-in form, where the account already has its own', async () => {
    saveLocalHoldings(FOUR);
    render(<AuthForm mode="login" />);
    await screen.findByLabelText('Email');
    expect(document.body.textContent).not.toContain('come along');
  });
});

describe('the words for what comes along', () => {
  it('counts one as one, and names only what is kept', () => {
    expect(comeAlongWords(0, 0)).toBeNull();
    expect(comeAlongWords(1, 0)).toEqual({ headline: 'Your holding comes along', line: 'It moves to your account when you sign in.' });
    expect(comeAlongWords(4, 0)).toEqual({ headline: 'Your 4 holdings come along', line: 'They move to your account when you sign in.' });
    expect(comeAlongWords(4, 1)).toEqual({ headline: 'Your 4 holdings come along', line: 'So does the name you watch. They move to your account when you sign in.' });
    expect(comeAlongWords(0, 1)).toEqual({ headline: 'The name you watch comes along', line: 'It moves to your account when you sign in.' });
    expect(comeAlongWords(0, 2)).toEqual({ headline: 'The 2 names you watch come along', line: 'They move to your account when you sign in.' });
  });
});
