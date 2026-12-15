// @vitest-environment jsdom
/**
 * Row 539 (V6-017): the checker saw /account/notifications signed out (now covered by
 * signed-out.test.tsx) but left Solo unchecked. On Solo the page has no delivery to set up: it says
 * so, offers no switch or button that looks like it would send anything, and links to an account.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/account/notifications' }));

import { BackToAccount } from '@/components/account/BackToAccount';
import { AccountSettings } from '@/components/AccountSettings';

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('/account/notifications on Solo (V6-017)', () => {
  it('says there is no delivery on Solo and offers nothing that would send', async () => {
    const { container } = render(<><BackToAccount /><AccountSettings section="notifications" /></>);
    expect(container.querySelectorAll('a[href="/account"]')).toHaveLength(1);
    expect(await screen.findByText('No notification delivery in Solo')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Notification limits');
    // None of the account controls: no settings group, no channel pills, no push or Telegram buttons.
    expect(container.querySelector('fieldset[aria-label="Notification settings"]')).toBeNull();
    expect(container.querySelector('[data-pills]')).toBeNull();
    expect(screen.queryByRole('button', { name: /push|telegram|whatsapp|slack|test/i })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText('Sign in to set up notifications.')).toBeNull();
    expect(screen.getByRole('link', { name: 'Create a free Community account' })).toBeTruthy();
  });
});
