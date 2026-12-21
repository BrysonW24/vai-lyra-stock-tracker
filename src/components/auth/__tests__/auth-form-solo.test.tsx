// @vitest-environment jsdom
/** Solo has no accounts: its sign-in and create-account pages draw no form, only the note and the way on. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

import { AuthForm } from '@/components/auth/AuthForm';

afterEach(cleanup);

describe.each(['login', 'signup'] as const)('Solo, %s', (mode) => {
  it('says there are no accounts, asks for nothing, and offers one way on', () => {
    render(<AuthForm mode={mode} />);
    expect(screen.getByText('Solo mode: there are no accounts here.')).toBeTruthy();
    expect(document.querySelector('form')).toBeNull();
    expect(document.querySelectorAll('input')).toHaveLength(0);
    const on = screen.getByRole('link', { name: 'Continue without an account' });
    expect(on.getAttribute('href')).toBe('/onboarding');
    expect(screen.queryByText(/Create an account|I have an account|How it works/)).toBeNull();
  });
});
