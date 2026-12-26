/** What the form is told when the trade log route does not log a buy: its own words when nothing was saved, "check your log" when it may have been. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logAccountBuy } from '@/lib/account-trade';

const answers = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
const buy = () => logAccountBuy({ symbol: 'NVDA', shares: 5, price: 120, day: '2026-12-01' });

afterEach(() => vi.unstubAllGlobals());

describe('logAccountBuy', () => {
  it("shows the route's own words when it refused before saving: too many in a minute, too big, or not a trade", async () => {
    const words = 'That is a lot of trades in one minute, so nothing was changed: try again in a minute.';
    for (const status of [429, 413, 400]) {
      answers(status, { ok: false, error: words });
      expect(await buy()).toEqual({ ok: false, reason: words });
    }
  });

  it('says to check the trade log when the trade may have been saved', async () => {
    answers(503, { ok: false, error: 'Lyra could not confirm this was saved.' });
    expect(await buy()).toMatchObject({ ok: false, unsure: true, reason: expect.stringMatching(/check your trade log/) });
    answers(429, { ok: false });
    expect(await buy()).toMatchObject({ ok: false, unsure: true });
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    expect(await buy()).toMatchObject({ ok: false, unsure: true });
  });

  it('answers with the saved row when the route logged it', async () => {
    answers(200, { ok: true, data: { id: 'log-1', currency: 'USD' } });
    expect(await buy()).toEqual({ ok: true, log: { id: 'log-1', currency: 'USD', holdingHasDay: true } });
  });
});
