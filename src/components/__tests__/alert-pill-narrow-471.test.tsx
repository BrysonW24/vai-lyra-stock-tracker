// @vitest-environment jsdom
/**
 * Row 471: at 320px the header search was squeezed to 34px, too narrow for "Search", because the
 * alert pill kept its word. Under 360px the word is read out but takes no room; the pill keeps its
 * dot, its name and a 44px target. Renders the real pill and reads the rendered nodes.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AlertStatusBadge } from '@/components/AlertStatusBadge';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const client = { auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) } };
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true, createSupabaseBrowserClient: () => client }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the alert pill on a narrow phone (row 471)', () => {
  it('keeps its name for screen readers but gives its word\'s room to the search under 360px', async () => {
    vi.stubGlobal('fetch', async () => ({ json: async () => ({ snoozedUntil: null, preferences: { perStockPings: false, alertMode: 'muted', timezone: 'Australia/Sydney' } }) }));
    render(<AlertStatusBadge />);
    const pill = await screen.findByRole('button', { name: 'Alerts off' });
    const word = [...pill.querySelectorAll('span')].find((el) => el.textContent === 'Alerts off');
    expect(word, 'the word sits in its own span').toBeTruthy();
    expect(word!.className.split(' ')).toContain('max-[359px]:sr-only');
    expect(pill.className.split(' ')).toEqual(expect.arrayContaining(['max-sm:min-h-11', 'max-sm:min-w-11']));
  });
});
