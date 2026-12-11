// @vitest-environment jsdom
/** Row 436 (V4-069): a reader with no session is not offered to export or delete an account; a signed-in one gets 44px buttons. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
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
});

describe('account delete and export', () => {
  it('offers neither with no session', async () => {
    session = null;
    const { AccountSettings } = await import('@/components/AccountSettings');
    render(<AccountSettings section="account" />);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText('Delete my account data')).toBeNull();
    expect(screen.queryByText('Export my data')).toBeNull();
  });

  it('offers both, at 44px, once signed in', async () => {
    session = { user: { id: 'u1' } };
    const { AccountSettings } = await import('@/components/AccountSettings');
    render(<AccountSettings section="account" />);
    const del = await waitFor(() => screen.getByText('Delete my account data').closest('button')!);
    expect(del.className).toContain('min-h-11');
    expect(screen.getByText('Export my data').closest('a')!.className).toContain('min-h-11');
  });
});
