// @vitest-environment jsdom
/** Row 422 (V4-007, 008, 010, 143): labels on every box, the PIN rule in words, Lyra's own messages, a way to see the PIN. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const signUp = vi.fn();
const signInWithPassword = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { signUp, signInWithPassword, getSession: async () => ({ data: { session: null } }) } }),
}));

import { AuthForm, plainAuthError } from '@/components/auth/AuthForm';
import { cardChatReader, keepCardChat, keptCardChat } from '@/components/chat/card-answers';
import SupportPage from '@/app/support/page';
import LoginPage from '@/app/auth/login/page';
import { takeForgotEmail } from '@/lib/auth/pin-link';

afterEach(() => {
  cleanup();
  signUp.mockReset();
  signInWithPassword.mockReset();
});

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.submit(document.querySelector('form')!);

describe('sign up', () => {
  it('names every box, with the PIN rule in the PIN box\'s name', () => {
    render(<AuthForm mode="signup" />);
    expect(screen.getByLabelText('First name')).toBeTruthy();
    expect(screen.getByLabelText('Last name')).toBeTruthy();
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByLabelText('PIN (6 digits, numbers only)')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Create your account');
    expect(document.body.textContent).not.toContain('operator');
  });

  it('says what is wrong in Lyra\'s words, not the browser\'s, and sends nothing', async () => {
    render(<AuthForm mode="signup" />);
    type('Email', 'nobody');
    type(/PIN/, '12');
    submit();
    expect(await screen.findByText('Type your first name.')).toBeTruthy();
    expect(screen.getByText('Type it like name@example.com.')).toBeTruthy();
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

describe('after signing up', () => {
  it('asks the reader to check their email, with one way on', async () => {
    signUp.mockResolvedValue({ error: null });
    render(<AuthForm mode="signup" />);
    type('First name', 'Ana');
    type('Last name', 'Lee');
    type('Email', 'ana@example.com');
    type(/PIN/, '123456');
    submit();
    // The second of five (join-in-five-v3.html, frame 2).
    expect(await screen.findByRole('heading', { level: 1, name: 'Check your email' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Setup' }).getAttribute('aria-valuetext')).toBe('2 of 5');
    const said = document.body.textContent?.replace(/\s+/g, ' ') ?? '';
    for (const words of ['Tap the link we sent', 'It went to ana@example.com.', 'Open it on this device, in this browser.', 'Then you sign in with your PIN.']) expect(said).toContain(words);
    // Nothing is done yet, so nothing is green.
    expect(document.querySelector('[class*="bg-positive"]')).toBeNull();
    expect(screen.getByRole('link', { name: 'I opened it somewhere else' }).getAttribute('href')).toBe('/auth/login');
    expect(document.querySelector('form')).toBeNull();
    // One thing to do: the line under the form goes with it.
    expect(screen.queryByRole('link', { name: 'How it works' })).toBeNull();
    // A mistyped address has a way back to the form, with what was typed still there.
    fireEvent.click(screen.getByRole('button', { name: 'Use a different email' }));
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('ana@example.com');
  });
});

describe('sign in', () => {
  it('links to Forgot your PIN, handing on the email typed and never in the address; Support says the same', () => {
    render(<AuthForm mode="login" />);
    type('Email', 'ana@example.com');
    const forgot = screen.getByRole('link', { name: 'Forgot your PIN?' });
    expect(forgot.getAttribute('href')).toBe('/auth/forgot-pin');
    fireEvent.click(forgot);
    expect(takeForgotEmail()).toBe('ana@example.com');
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/support');
    cleanup();
    render(<SupportPage />);
    const support = document.body.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(support).toContain('On sign in, press Forgot your PIN?');
    expect(support).not.toContain('cannot reset a PIN');
  });

  it('tells a reader whose link failed to sign in or press Forgot your PIN?', async () => {
    render(await LoginPage({ searchParams: Promise.resolve({ error: 'confirm_failed' }) }));
    const said = document.body.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(said).toContain('That link did not work.');
    expect(said).toContain('Sign in, or press Forgot your PIN?');
    expect(said).not.toContain('sign up again');
    expect(screen.getByRole('link', { name: 'Forgot your PIN?' })).toBeTruthy();
  });

  it('draws no Forgot your PIN link on create an account', () => {
    render(<AuthForm mode="signup" />);
    expect(screen.queryByText('Forgot your PIN?')).toBeNull();
  });

  it('sends the email and PIN, and puts a wrong pair under the PIN box', async () => {
    signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    render(<AuthForm mode="login" />);
    type('Email', 'ana@example.com');
    type(/PIN/, '123456');
    submit();
    const line = await screen.findByText('That email and PIN do not match.');
    expect(screen.getByLabelText(/PIN/).getAttribute('aria-describedby')).toBe(line.id);
    expect(signInWithPassword).toHaveBeenCalledWith({ email: 'ana@example.com', password: '123456' });
  });

  it('clears what Ask told the last person here, whose session may have run out without a sign-out', async () => {
    const ask = { card: 'Ones to watch', question: 'Why is NWR on this list?' };
    keepCardChat(ask, true, { messages: [], suggestions: [], codeNext: {}, nextLink: null, failed: null, bookInChat: false }, cardChatReader());
    expect(keptCardChat(ask, true)).not.toBeNull();
    signInWithPassword.mockResolvedValue({ error: null });
    render(<AuthForm mode="login" />);
    type('Email', 'ana@example.com');
    type(/PIN/, '123456');
    submit();
    await waitFor(() => expect(keptCardChat(ask, true)).toBeNull());
  });

  it('explains a confirmation link that failed, until the next try', () => {
    render(<AuthForm mode="login" linkProblem={['That link did not work.', 'It may have expired or been used.']} />);
    expect(screen.getByText('That link did not work.')).toBeTruthy();
    submit();
    expect(screen.queryByText('That link did not work.')).toBeNull();
  });

  it('plain wording for a wrong email or PIN', () => {
    expect(plainAuthError('Invalid login credentials', 'login')).toBe('That email and PIN do not match.');
    expect(plainAuthError('Email not confirmed', 'login')).toMatch(/Confirm your email first/);
  });
});

describe('as the renders draw it (auth-sign-in.html; join-in-five-v3.html, frame 1)', () => {
  it('login: back and the mark in a row, the name on its own line at 34px, both buttons 52px', () => {
    render(<AuthForm mode="login" />);
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toBe('Sign in');
    expect(heading.className).toContain('text-figure');
    // The back arrow sits in the row above the name, not beside it.
    const back = screen.getByRole('link', { name: 'Back' });
    expect(back.getAttribute('href')).toBe('/welcome');
    expect(back.parentElement!.contains(heading)).toBe(false);
    const main = document.querySelector('button[type="submit"]')!;
    expect(main.className).toContain('min-h-[52px]');
    expect(screen.getByRole('link', { name: 'Create an account' }).className).toContain('min-h-[52px]');
  });

  it('signup: the first of five, with a way back, a way to sign in and a labelled example', () => {
    render(<AuthForm mode="signup" />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Create your account');
    expect(screen.getByRole('progressbar', { name: 'Setup' }).getAttribute('aria-valuetext')).toBe('1 of 5');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/welcome');
    expect(screen.getByRole('link', { name: 'I have an account' }).getAttribute('href')).toBe('/auth/login');
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    expect(screen.getByText('Example, not yours')).toBeTruthy();
  });
});
