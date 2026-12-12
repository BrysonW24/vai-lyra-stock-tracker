// @vitest-environment jsdom
/** Row 436 (V4-069): account deletion is separate, signed in and explicitly confirmed. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let session: object | null = null;
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {} }), usePathname: () => '/account', useSearchParams: () => new URLSearchParams() }));

afterEach(() => {
  cleanup();
  vi.resetModules();
  vi.unstubAllGlobals();
});

describe('account delete and export', () => {
  it('offers neither with no session', async () => {
    session = null;
    const { AccountSettings } = await import('@/components/AccountSettings');
    render(<AccountSettings section="account" />);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText('Danger zone')).toBeNull();
    expect(screen.queryByText('Review account deletion')).toBeNull();
    expect(screen.queryByText('Export my data')).toBeNull();
  });

  it('keeps the 44px export link separate from the 44px delete controls', async () => {
    session = { user: { id: 'u1' } };
    const { AccountSettings } = await import('@/components/AccountSettings');
    render(<AccountSettings section="account" />);
    const opener = await screen.findByRole('button', { name: 'Review account deletion' });
    expect(opener.className).toContain('min-h-11');
    expect(screen.getByRole('link', { name: 'Export my data' }).className).toContain('min-h-11');
    expect(screen.queryByRole('button', { name: 'Delete my account data' })).toBeNull();
    fireEvent.click(opener);
    expect(screen.getByRole('button', { name: 'Delete my account data' }).className).toContain('min-h-11');
    expect(screen.getByText(/STOP there ends them/)).toBeTruthy();
  });

  it('requires the exact word and resets the confirmation on cancel', async () => {
    session = { user: { id: 'u1' } };
    const fetchStub = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'Please try again.' }) });
    vi.stubGlobal('fetch', fetchStub);
    const { AccountSettings } = await import('@/components/AccountSettings');
    render(<AccountSettings section="account" />);

    const opener = await screen.findByRole('button', { name: 'Review account deletion' });
    fireEvent.click(opener);
    const input = screen.getByRole('textbox', { name: 'Type DELETE to confirm' }) as HTMLInputElement;
    const submit = screen.getByRole('button', { name: 'Delete my account data' }) as HTMLButtonElement;
    expect(document.activeElement).toBe(input);
    expect(submit.disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'delete' } });
    fireEvent.submit(submit.form!);
    expect(fetchStub).not.toHaveBeenCalledWith('/api/account', { method: 'DELETE' });

    fireEvent.change(input, { target: { value: 'DELETE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(opener);
    fireEvent.click(opener);
    const reopenedInput = screen.getByRole('textbox', { name: 'Type DELETE to confirm' }) as HTMLInputElement;
    expect(reopenedInput.value).toBe('');

    fireEvent.change(reopenedInput, { target: { value: 'DELETE' } });
    const confirmedSubmit = screen.getByRole('button', { name: 'Delete my account data' }) as HTMLButtonElement;
    expect(confirmedSubmit.disabled).toBe(false);
    fireEvent.click(confirmedSubmit);
    expect(fetchStub.mock.calls.filter((args) => args[1]?.method === 'DELETE')).toEqual([
      ['/api/account', { method: 'DELETE' }],
    ]);
    expect(await screen.findByText('Please try again.')).toBeTruthy();
  });
});
