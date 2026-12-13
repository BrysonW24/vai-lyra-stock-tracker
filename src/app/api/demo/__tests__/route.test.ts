/**
 * The read-only demo entry. It opens the app: a 13 Dec walk found "Try the read-only demo" dropping
 * the visitor into the setup questions instead. ?fresh=1 still replays setup, for reviewing it.
 */
import { describe, expect, it } from 'vitest';
import { GET } from '../route';

function req(cookie?: string): Request {
  return new Request('http://localhost/api/demo', { headers: cookie ? { cookie } : {} });
}

describe('GET /api/demo (Explore the demo first)', () => {
  it.each([undefined, 'lyra_demo_toured=1', 'lyra_onboarded=1'])('opens the app, not setup (cookie: %s)', async (cookie) => {
    const res = await GET(req(cookie));
    expect(res.status).toBeGreaterThanOrEqual(302);
    expect(new URL(res.headers.get('location') ?? '').pathname).toBe('/');
    const cookies = res.headers.getSetCookie().join('; ');
    expect(cookies).toContain('lyra_demo=1');
    // Looking around is not finishing setup, so it must not stamp that.
    expect(cookies).not.toContain('lyra_onboarded');
  });

  it('?fresh=1 resets the tour even for a genuinely-toured visitor and clears the stamps', async () => {
    const res = await GET(
      new Request('http://localhost/api/demo?fresh=1', { headers: { cookie: 'lyra_demo_toured=1; lyra_onboarded=1' } }),
    );
    expect(res.headers.get('location')).toContain('/onboarding?fresh=1');
    const cookies = res.headers.getSetCookie().join(' | ');
    expect(cookies).toContain('lyra_demo=1'); // demo mode stays on
    // Both stamps expire (Max-Age=0), so the journey replays from the first beat.
    expect(cookies).toMatch(/lyra_demo_toured=;[^|]*Max-Age=0/i);
    expect(cookies).toMatch(/lyra_onboarded=;[^|]*Max-Age=0/i);
  });
});
