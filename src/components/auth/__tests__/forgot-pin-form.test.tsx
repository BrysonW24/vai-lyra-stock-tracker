// @vitest-environment jsdom
/** auth-forgot-pin-b-v3.html, frames 2, 3, 6, 7 and 8: ask for the link, then check the email. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const resetPasswordForEmail = vi.fn();
let accounts = true;
let inApp = false;
vi.mock('@/lib/native/platform', () => ({ useIsNativeShell: () => inApp }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => accounts,
  createSupabaseBrowserClient: () => (accounts ? { auth: { resetPasswordForEmail } } : null),
}));

import { ForgotPinForm } from '@/components/auth/ForgotPinForm';
import { keepForgotEmail, SEND_GAP_MS } from '@/lib/auth/pin-link';

afterEach(() => {
  cleanup();
  resetPasswordForEmail.mockReset();
  sessionStorage.clear();
  window.localStorage.removeItem('lyra_pin_link_sent');
  accounts = true;
  inApp = false;
});

const email = () => screen.getByLabelText('Email') as HTMLInputElement;
const submit = () => fireEvent.submit(document.querySelector('form')!);
const words = () => document.body.textContent?.replace(/\s+/g, ' ') ?? '';

describe('Forgot your PIN, step 1', () => {
  it('starts with the email typed on sign in, and says step 1 of 3', async () => {
    keepForgotEmail('sam@example.com');
    render(<ForgotPinForm />);
    await waitFor(() => expect(email().value).toBe('sam@example.com'));
    expect(screen.getByRole('progressbar', { name: 'Forgot your PIN' }).getAttribute('aria-valuetext')).toBe('1 of 3');
    expect(screen.getByRole('button', { name: 'Email me a link' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to sign in' }).getAttribute('href')).toBe('/auth/login');
  });

  it('asks for an email before it sends anything', () => {
    render(<ForgotPinForm />);
    submit();
    expect(words()).toContain('Type your email, like name@example.com.');
    fireEvent.change(email(), { target: { value: 'not an email' } });
    submit();
    expect(words()).toContain('Type it like name@example.com.');
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('sends the link to the callback address, with no email in it', async () => {
    resetPasswordForEmail.mockResolvedValue({ error: null });
    render(<ForgotPinForm />);
    fireEvent.change(email(), { target: { value: ' sam@example.com ' } });
    submit();
    await waitFor(() => expect(words()).toContain('Check your email'));
    expect(resetPasswordForEmail).toHaveBeenCalledTimes(1);
    const [to, options] = resetPasswordForEmail.mock.calls[0]!;
    expect(to).toBe('sam@example.com');
    expect(options.redirectTo).toBe(`${window.location.origin}/auth/callback`);
  });

  it('says the email was not sent, in its own words, and offers to try again', async () => {
    resetPasswordForEmail.mockResolvedValue({ error: { message: 'smtp: connection refused by 10.0.0.4' } });
    render(<ForgotPinForm />);
    fireEvent.change(email(), { target: { value: 'sam@example.com' } });
    submit();
    await waitFor(() => expect(words()).toContain('The email was not sent, and nothing has changed.'));
    expect(words()).not.toContain('smtp');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(email().value).toBe('sam@example.com');
  });

  it('says the same when the request itself breaks', async () => {
    resetPasswordForEmail.mockRejectedValue(new Error('network down'));
    render(<ForgotPinForm />);
    fireEvent.change(email(), { target: { value: 'sam@example.com' } });
    submit();
    await waitFor(() => expect(words()).toContain('The email was not sent, and nothing has changed.'));
  });
});

describe('Forgot your PIN, step 2', () => {
  const sent = async () => {
    resetPasswordForEmail.mockResolvedValue({ error: null });
    render(<ForgotPinForm />);
    fireEvent.change(email(), { target: { value: 'sam@example.com' } });
    submit();
    await waitFor(() => expect(words()).toContain('Check your email'));
  };

  it('names where it was sent and what to do, and says step 2 of 3', async () => {
    await sent();
    expect(words()).toContain('Sent to sam@example.com');
    expect(words()).toContain('Open it in this browser');
    expect(words()).toContain('If it is not there, look in junk');
    expect(screen.getByRole('progressbar', { name: 'Forgot your PIN' }).getAttribute('aria-valuetext')).toBe('2 of 3');
  });

  it('says nothing about whether that email has an account', async () => {
    await sent();
    expect(words()).not.toMatch(/no account|not found|does not exist|has an account/i);
  });

  /** The tab's note of the last ask, moved back so the minute has passed. */
  const aMinuteLater = () => window.localStorage.setItem('lyra_pin_link_sent', String(Date.now() - SEND_GAP_MS - 1));

  it('does not ask again inside a minute, and says to wait', async () => {
    await sent();
    fireEvent.click(screen.getByRole('button', { name: 'Send it again' }));
    expect(words()).toContain('Wait a minute, then send it again.');
    expect(words()).toContain('Check your email');
    expect(resetPasswordForEmail).toHaveBeenCalledTimes(1);
  });

  it('waits the same for a different email, and after the page is opened again', async () => {
    await sent();
    fireEvent.click(screen.getByRole('button', { name: 'Use a different email' }));
    fireEvent.change(email(), { target: { value: 'someone-else@example.com' } });
    submit();
    expect(words()).toContain('Wait a minute, then send it again.');
    cleanup();
    render(<ForgotPinForm />);
    fireEvent.change(email(), { target: { value: 'third@example.com' } });
    submit();
    expect(words()).toContain('Wait a minute, then send it again.');
    expect(resetPasswordForEmail).toHaveBeenCalledTimes(1);
  });

  it('waits the same after an ask that failed', async () => {
    resetPasswordForEmail.mockResolvedValue({ error: { message: 'boom' } });
    render(<ForgotPinForm />);
    fireEvent.change(email(), { target: { value: 'sam@example.com' } });
    submit();
    await waitFor(() => expect(words()).toContain('The email was not sent, and nothing has changed.'));
    submit();
    expect(words()).toContain('Wait a minute, then send it again.');
    expect(resetPasswordForEmail).toHaveBeenCalledTimes(1);
  });

  it('sends it again to the same email once the minute has passed', async () => {
    await sent();
    aMinuteLater();
    fireEvent.click(screen.getByRole('button', { name: 'Send it again' }));
    await waitFor(() => expect(resetPasswordForEmail).toHaveBeenCalledTimes(2));
    expect(resetPasswordForEmail.mock.calls[1]![0]).toBe('sam@example.com');
  });

  it("puts the service's own too-many in Lyra's words, and stays on the step", async () => {
    await sent();
    aMinuteLater();
    resetPasswordForEmail.mockResolvedValue({ error: { message: 'email rate limit exceeded' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send it again' }));
    await waitFor(() => expect(words()).toContain('Too many tries, so wait a minute and try again.'));
    expect(words()).toContain('Check your email');
  });

  it("reads the same when the service asks for its own short wait: Check your email, and no trouble line", async () => {
    await sent();
    aMinuteLater();
    resetPasswordForEmail.mockResolvedValue({ error: { message: 'For security purposes, you can only request this after 30 seconds.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send it again' }));
    await waitFor(() => expect(resetPasswordForEmail).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send it again' })).toBeTruthy());
    expect(words()).toContain('Check your email');
    expect(words()).not.toContain('Too many tries');
    expect(words()).not.toContain('The email was not sent');
  });

  it('goes back to the box for a different email', async () => {
    await sent();
    fireEvent.click(screen.getByRole('button', { name: 'Use a different email' }));
    expect(email().value).toBe('sam@example.com');
    expect(screen.getByRole('button', { name: 'Email me a link' })).toBeTruthy();
  });
});

describe('Forgot your PIN in the iPhone app', () => {
  it('says to do it in Safari, gives the address, and sends nothing', () => {
    inApp = true;
    render(<ForgotPinForm />);
    expect(words()).toContain('Do this in Safari');
    expect(words()).toContain('lyra.vivacityai.com.au');
    expect(words()).toContain('Your new PIN then works here too.');
    expect(screen.queryByLabelText('Email')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Email me a link' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to sign in' }).getAttribute('href')).toBe('/auth/login');
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });
});

describe('Forgot your PIN in Solo', () => {
  it('says there are no accounts, and draws no box', () => {
    accounts = false;
    render(<ForgotPinForm />);
    expect(words()).toContain('Solo mode: there are no accounts here.');
    expect(screen.queryByLabelText('Email')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to sign in' }).getAttribute('href')).toBe('/auth/login');
  });
});
