// @vitest-environment jsdom
/** auth-forgot-pin-b-v3.html, frames 4, 5 and 9: choose a new PIN, typed twice; then signed in; or the link did not work. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const updateUser = vi.fn();
const signOut = vi.fn();
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { updateUser, signOut, getSession: async () => ({ data: { session: null } }) } }),
}));
vi.mock('@/lib/own-from-account', () => ({ fillFromAccount: vi.fn(async () => {}) }));

import { NewPinForm } from '@/components/auth/NewPinForm';

afterEach(() => {
  cleanup();
  updateUser.mockReset();
  signOut.mockReset();
});

const box = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string | RegExp, value: string) => fireEvent.change(box(label), { target: { value } });
const save = () => fireEvent.submit(document.querySelector('form')!);
const words = () => document.body.textContent?.replace(/\s+/g, ' ') ?? '';

describe('Choose a new PIN', () => {
  it('says step 3 of 3 and keeps the digits hidden until asked', () => {
    render(<NewPinForm ready />);
    expect(screen.getByRole('progressbar', { name: 'Forgot your PIN' }).getAttribute('aria-valuetext')).toBe('3 of 3');
    expect(box(/^New PIN/).type).toBe('password');
    expect(box('Type it again').type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show the digits' }));
    expect(box(/^New PIN/).type).toBe('text');
    expect(box('Type it again').type).toBe('text');
    expect(screen.getByRole('button', { name: 'Hide the digits' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('takes numbers only, six of them', () => {
    render(<NewPinForm ready />);
    type(/^New PIN/, '12ab34567890');
    expect(box(/^New PIN/).value).toBe('123456');
  });

  it('saves nothing until the PIN is six digits and typed the same twice', () => {
    render(<NewPinForm ready />);
    type(/^New PIN/, '1234');
    save();
    expect(words()).toContain('Your PIN is 6 digits, numbers only.');
    type(/^New PIN/, '123456');
    save();
    expect(words()).toContain('Type the PIN again.');
    type('Type it again', '123457');
    save();
    expect(words()).toContain('The two PINs are not the same.');
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('saves the PIN, says the reader is signed in, and signs nobody else out', async () => {
    updateUser.mockResolvedValue({ error: null });
    render(<NewPinForm ready />);
    type(/^New PIN/, '246810');
    type('Type it again', '246810');
    save();
    await waitFor(() => expect(words()).toContain('Your PIN is changed'));
    expect(updateUser).toHaveBeenCalledWith({ password: '246810' });
    expect(words()).toContain('You are signed in');
    expect(words()).toContain('Other devices');
    expect(words()).toContain('Still signed in');
    expect(signOut).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Go to Home' }).getAttribute('href')).toBe('/');
    expect(words()).not.toContain('246810');
  });

  it('signs other devices out only when asked, and only the others', async () => {
    updateUser.mockResolvedValue({ error: null });
    signOut.mockResolvedValue({ error: null });
    render(<NewPinForm ready />);
    type(/^New PIN/, '246810');
    type('Type it again', '246810');
    save();
    await waitFor(() => expect(words()).toContain('Your PIN is changed'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out other devices' }));
    await waitFor(() => expect(words()).toContain('Signed out'));
    expect(signOut).toHaveBeenCalledWith({ scope: 'others' });
    expect(screen.queryByRole('button', { name: 'Sign out other devices' })).toBeNull();
  });

  it('says so when the others could not be signed out, and lets the reader try again', async () => {
    updateUser.mockResolvedValue({ error: null });
    signOut.mockResolvedValue({ error: { message: 'boom' } });
    render(<NewPinForm ready />);
    type(/^New PIN/, '246810');
    type('Type it again', '246810');
    save();
    await waitFor(() => expect(words()).toContain('Your PIN is changed'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out other devices' }));
    await waitFor(() => expect(words()).toContain('Not signed out, so try again'));
    expect(screen.getByRole('button', { name: 'Sign out other devices' })).toBeTruthy();
  });

  it('puts a refusal under the box in its own words, and stays on the step', async () => {
    updateUser.mockResolvedValue({ error: { message: 'New password should be different from the old password.' } });
    render(<NewPinForm ready />);
    type(/^New PIN/, '246810');
    type('Type it again', '246810');
    save();
    await waitFor(() => expect(words()).toContain('Choose a PIN other than the one you have now.'));
    expect(screen.getByRole('button', { name: 'Save PIN' })).toBeTruthy();
  });

  it('says the link did not work when the reader is no longer signed in', async () => {
    updateUser.mockResolvedValue({ error: { message: 'Auth session missing!' } });
    render(<NewPinForm ready />);
    type(/^New PIN/, '246810');
    type('Type it again', '246810');
    save();
    await waitFor(() => expect(words()).toContain('That link did not work'));
    expect(screen.getByRole('link', { name: 'Send a new link' }).getAttribute('href')).toBe('/auth/forgot-pin');
  });
});

describe('a link that did not work', () => {
  it('draws no PIN box, and offers a new link and the way back', () => {
    render(<NewPinForm ready={false} />);
    expect(words()).toContain('That link did not work');
    expect(words()).toContain('It may have expired or been used.');
    expect(screen.queryByLabelText(/^New PIN/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Send a new link' }).getAttribute('href')).toBe('/auth/forgot-pin');
    expect(screen.getByRole('link', { name: 'Back to sign in' }).getAttribute('href')).toBe('/auth/login');
  });
});
