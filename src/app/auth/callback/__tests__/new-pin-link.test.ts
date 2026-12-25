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

const NEW_PIN_LINK = { data: { redirectType: 'recovery' }, error: null };
const OTHER_LINK = { data: { redirectType: null }, error: null };

describe('the page an emailed link opens', () => {
  it('goes on to the new PIN page for a new PIN link, and opens that page', async () => {
    exchangeCodeForSession.mockResolvedValue(NEW_PIN_LINK);
    const answer = await open(`${PIN_LINK_ASKED}=1`);
    expect(answer.headers.get('location')).toBe('http://localhost/auth/new-pin');
    expect(setCookies(answer)).toMatch(new RegExp(`${NEW_PIN_OPEN}=1;.*Path=/auth`, 'i'));
    expect(setCookies(answer)).toMatch(new RegExp(`${PIN_LINK_ASKED}=;.*Max-Age=0`, 'i'));
  });

  it('does not open the new PIN page for another kind of link, even when a new PIN link was asked for here', async () => {
    exchangeCodeForSession.mockResolvedValue(OTHER_LINK);
    const answer = await open(`${PIN_LINK_ASKED}=1`);
    expect(answer.headers.get('location')).toBe('http://localhost/');
    expect(setCookies(answer)).not.toContain(`${NEW_PIN_OPEN}=1`);
  });

  it('goes to the new PIN page without opening it when that link failed', async () => {
    exchangeCodeForSession.mockResolvedValue({ data: { redirectType: null }, error: { message: 'expired' } });
    const answer = await open(`${PIN_LINK_ASKED}=1`);
    expect(answer.headers.get('location')).toBe('http://localhost/auth/new-pin');
    expect(setCookies(answer)).not.toContain(`${NEW_PIN_OPEN}=1`);
    expect(setCookies(answer)).toMatch(new RegExp(`${PIN_LINK_ASKED}=;.*Max-Age=0`, 'i'));
  });

  it('does the same for an old or used link, which comes back with no code', async () => {
    for (const address of ['http://localhost/auth/callback', 'http://localhost/auth/callback?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired']) {
      const answer = await open(`${PIN_LINK_ASKED}=1`, address);
      expect(answer.headers.get('location')).toBe('http://localhost/auth/new-pin');
      expect(setCookies(answer)).not.toContain(`${NEW_PIN_OPEN}=1`);
      expect(setCookies(answer)).toMatch(new RegExp(`${PIN_LINK_ASKED}=;.*Max-Age=0`, 'i'));
    }
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('leaves every other link as it was', async () => {
    exchangeCodeForSession.mockResolvedValue(OTHER_LINK);
    const fine = await open();
    expect(fine.headers.get('location')).toBe('http://localhost/');
    expect(setCookies(fine)).not.toContain(NEW_PIN_OPEN);

    exchangeCodeForSession.mockResolvedValue({ data: { redirectType: null }, error: { message: 'expired' } });
    const failed = await open();
    expect(failed.headers.get('location')).toBe('http://localhost/auth/login?error=confirm_failed');

    const noCode = await open(undefined, 'http://localhost/auth/callback');
    expect(noCode.headers.get('location')).toBe('http://localhost/auth/login?error=missing_code');
    expect(setCookies(noCode)).not.toContain(NEW_PIN_OPEN);
  });

  it('sends an old link opened elsewhere to sign in, saying it did not work', async () => {
    const old = await open(undefined, 'http://localhost/auth/callback?error=access_denied&error_code=otp_expired');
    expect(old.headers.get('location')).toBe('http://localhost/auth/login?error=confirm_failed');
    expect(setCookies(old)).not.toContain(NEW_PIN_OPEN);
    const other = await open(undefined, 'http://localhost/auth/callback?error=access_denied&error_code=something_else');
    expect(other.headers.get('location')).toBe('http://localhost/auth/login?error=missing_code');
  });
});
