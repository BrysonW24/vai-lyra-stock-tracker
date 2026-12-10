// @vitest-environment jsdom
/** Row 422 (V4-007, 008, 010, 143): labels on every box, the PIN rule in words, Lyra's own messages, a way to see the PIN. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const signUp = vi.fn();
const signInWithPassword = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ createSupabaseBrowserClient: () => ({ auth: { signUp, signInWithPassword } }) }));

import { AuthForm, plainAuthError } from '@/components/auth/AuthForm';

afterEach(() => {
  cleanup();
  signUp.mockReset();
  signInWithPassword.mockReset();
});

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.submit(document.querySelector('form')!);

describe('sign up', () => {
  it('names every box, with the PIN rule in its label, and calls the account a Lyra account', () => {
    render(<AuthForm mode="signup" />);
    expect(screen.getByLabelText('First name')).toBeTruthy();
    expect(screen.getByLabelText('Last name')).toBeTruthy();
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByLabelText('PIN (6 digits, numbers only)')).toBeTruthy();
    expect(document.body.textContent).toContain('Create your Lyra account');
    expect(document.body.textContent).not.toContain('operator');
  });

  it('says what is wrong in Lyra\'s words, not the browser\'s, and sends nothing', async () => {
    render(<AuthForm mode="signup" />);
    type('Email', 'nobody');
    type(/PIN/, '12');
    submit();
    expect(await screen.findByText('Type your first name.')).toBeTruthy();
    expect(screen.getByText(/does not look like an email address/)).toBeTruthy();
    expect(screen.getByText('Your PIN is 6 digits, numbers only.')).toBeTruthy();
    expect(signUp).not.toHaveBeenCalled();
    expect(document.querySelector('form')!.noValidate).toBe(true);
  });

  it('says so when letters are typed in the PIN box', () => {
    render(<AuthForm mode="signup" />);
    type(/PIN/, '12ab');
    expect((screen.getByLabelText(/PIN/) as HTMLInputElement).value).toBe('12');
    expect(screen.getByText('Numbers only - 6 digits.')).toBeTruthy();
  });

  it('lets the reader see the PIN they typed', () => {
    render(<AuthForm mode="signup" />);
    const box = screen.getByLabelText(/PIN/) as HTMLInputElement;
    expect(box.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(box.type).toBe('text');
  });

  it('turns the service\'s "already registered" into a plain sentence', async () => {
    signUp.mockResolvedValue({ error: { message: 'User already registered' } });
    render(<AuthForm mode="signup" />);
    type('First name', 'Ana');
    type('Last name', 'Lee');
    type('Email', 'ana@example.com');
    type(/PIN/, '123456');
    submit();
    expect(await screen.findByText('That email already has an account. Sign in instead.')).toBeTruthy();
    await waitFor(() => expect(signUp).toHaveBeenCalledTimes(1));
  });
});

describe('sign in', () => {
  it('says there is no PIN reset yet, in the open', () => {
    render(<AuthForm mode="login" />);
    expect(document.body.textContent).toContain('Sign in to Lyra');
    expect(document.body.textContent).toContain('Forgot your PIN? Lyra cannot reset a PIN by email yet.');
  });

  it('plain wording for a wrong email or PIN', () => {
    expect(plainAuthError('Invalid login credentials', 'login')).toBe('That email and PIN do not match. Check both, or create an account if you are new.');
    expect(plainAuthError('Email not confirmed', 'login')).toMatch(/Confirm your email first/);
  });
});
