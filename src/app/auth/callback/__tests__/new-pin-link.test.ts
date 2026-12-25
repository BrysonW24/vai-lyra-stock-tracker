import { afterEach, describe, expect, it, vi } from 'vitest';

const exchangeCodeForSession = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ auth: { exchangeCodeForSession, getUser: async () => ({ data: { user: null } }) } }),
}));
vi.mock('@/lib/people/link', () => ({ linkIdentity: vi.fn(async () => {}) }));

import { GET } from '../route';
import { NEW_PIN_OPEN, PIN_LINK_ASKED } from '@/lib/auth/pin-link';

afterEach(() => exchangeCodeForSession.mockReset());

const open = (cookie?: string, address = 'http://localhost/auth/callback?code=abc') =>
  GET(new Request(address, { headers: cookie ? { cookie } : {} }));
const setCookies = (answer: Response) => answer.headers.getSetCookie().join('\n');

describe('the page an emailed link opens', () => {
  it('goes on to the new PIN page when the link was asked for in this browser, and opens that page', async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const answer = await open(`${PIN_LINK_ASKED}=1`);
    expect(answer.headers.get('location')).toBe('http://localhost/auth/new-pin');
    expect(setCookies(answer)).toMatch(new RegExp(`${NEW_PIN_OPEN}=1;.*Path=/auth`, 'i'));
    expect(setCookies(answer)).toMatch(new RegExp(`${PIN_LINK_ASKED}=;.*Max-Age=0`, 'i'));
  });

  it('goes to the new PIN page without opening it when that link failed', async () => {
    exchangeCodeForSession.mockResolvedValue({ error: { message: 'expired' } });
    const answer = await open(`${PIN_LINK_ASKED}=1`);
    expect(answer.headers.get('location')).toBe('http://localhost/auth/new-pin');
    expect(setCookies(answer)).not.toContain(`${NEW_PIN_OPEN}=1`);
  });

  it('leaves every other link as it was', async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const fine = await open();
    expect(fine.headers.get('location')).toBe('http://localhost/');
    expect(setCookies(fine)).not.toContain(NEW_PIN_OPEN);

    exchangeCodeForSession.mockResolvedValue({ error: { message: 'expired' } });
    const failed = await open();
    expect(failed.headers.get('location')).toBe('http://localhost/auth/login?error=confirm_failed');
  });

  it('never opens the new PIN page for a link with no code', async () => {
    const answer = await open(`${PIN_LINK_ASKED}=1`, 'http://localhost/auth/callback');
    expect(answer.headers.get('location')).toBe('http://localhost/auth/login?error=missing_code');
    expect(setCookies(answer)).not.toContain(NEW_PIN_OPEN);
  });
});
