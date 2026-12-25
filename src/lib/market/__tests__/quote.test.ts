import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lookupMarketQuote, lookupMarketQuoteUncached } from '@/lib/market/quote';
import { cacheGet, cacheSet, resetCacheForTests } from '@/lib/cache';

/**
 * Quote-cache integration: pins the load-bearing invariants of the 60s quote cache.
 *  - valid quotes are cached under quote:SYMBOL and short-circuit Yahoo on the next call
 *  - INVALID results are never written (a transient Yahoo outage must not pin "no data")
 *  - the uncached lookup (used to log fill prices) always bypasses the cache
 */

/** The companies' real names: a ticker answered under another company's name is not priced (same-company.test.ts). */
const NAMES: Record<string, string> = { AAPL: 'Apple Inc.', NVDA: 'NVIDIA Corporation', AMD: 'Advanced Micro Devices, Inc.' };

const yahooBody = (symbol: string, price: number) =>
  JSON.stringify({
    chart: {
      result: [
        {
          meta: {
            symbol,
            // As the source answers: an ASX listing is in Australian dollars.
            currency: symbol.endsWith('.AX') ? 'AUD' : 'USD',
            exchangeName: 'NMS',
            regularMarketPrice: price,
            regularMarketTime: 1765414800,
            chartPreviousClose: price - 1,
            shortName: NAMES[symbol] ?? `${symbol} Inc.`,
          },
        },
      ],
    },
  });

describe('lookupMarketQuote cache integration', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    // Hermetic: force the in-process cache backend even if a shell exports real creds.
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    vi.stubEnv('KV_REST_API_URL', '');
    vi.stubEnv('KV_REST_API_TOKEN', '');
    vi.unstubAllGlobals();
    resetCacheForTests();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    resetCacheForTests();
  });

  it.each(['..', '.', '-'])('says %s is not a ticker, and asks no price source', async (symbol) => {
    const fetchMock = vi.fn(async () => new Response(yahooBody('AAPL', 210)));
    vi.stubGlobal('fetch', fetchMock);
    for (const lookup of [lookupMarketQuote, lookupMarketQuoteUncached]) {
      expect(await lookup(symbol)).toMatchObject({ valid: false, error: 'Enter a ticker symbol.' });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('caches a valid quote and short-circuits Yahoo on the second call', async () => {
    const fetchMock = vi.fn(async () => new Response(yahooBody('AAPL', 210)));
    vi.stubGlobal('fetch', fetchMock);

    const first = await lookupMarketQuote('AAPL');
    expect(first.valid).toBe(true);
    expect(first.price).toBe(210);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await lookupMarketQuote('AAPL');
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1); // served from cache, not Yahoo
  });

  it('never caches an invalid result - a transient outage cannot pin "no data"', async () => {
    let down = true;
    const fetchMock = vi.fn(async () =>
      down ? new Response('gone', { status: 500 }) : new Response(yahooBody('NVDA', 130)),
    );
    vi.stubGlobal('fetch', fetchMock);

    const outage = await lookupMarketQuote('NVDA');
    expect(outage.valid).toBe(false);
    expect(await cacheGet('quote:NVDA')).toBeNull(); // nothing pinned

    down = false;
    const recovered = await lookupMarketQuote('NVDA');
    expect(recovered.valid).toBe(true);
    expect(recovered.price).toBe(130);
  });

  it('a pre-seeded cache entry short-circuits the network entirely', async () => {
    const seeded = {
      valid: true, symbol: 'MSFT', name: 'Microsoft', price: 500,
      currency: 'USD', exchange: 'NMS', changePercent: 1,
    };
    await cacheSet('quote:MSFT', seeded, 60);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect(await lookupMarketQuote('MSFT')).toEqual(seeded);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lookupMarketQuoteUncached bypasses the cache (fill prices must be fresh)', async () => {
    await cacheSet('quote:AMD', { valid: true, symbol: 'AMD', name: null, price: 1, currency: 'USD', exchange: null, changePercent: null }, 60);
    const fetchMock = vi.fn(async () => new Response(yahooBody('AMD', 155)));
    vi.stubGlobal('fetch', fetchMock);

    const fresh = await lookupMarketQuoteUncached('AMD');
    expect(fresh.price).toBe(155); // fetched, not the stale cached 1
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never asks Next to save the price: the request carries no-store and no revalidate window', async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit & { next?: { revalidate?: number } }) =>
      new Response(yahooBody(url.split('/chart/')[1]!.split('?')[0]!, 141.22)));
    vi.stubGlobal('fetch', fetchMock);

    await lookupMarketQuoteUncached('NVDA');
    await lookupMarketQuote('AMD');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.cache).toBe('no-store');
      expect(init?.next?.revalidate).toBeUndefined();
    }
  });

  it('an uncached lookup asks the source every time, so a second one gets the price as it is then', async () => {
    let price = 127.53;
    const fetchMock = vi.fn(async () => new Response(yahooBody('NVDA', price)));
    vi.stubGlobal('fetch', fetchMock);

    expect((await lookupMarketQuoteUncached('NVDA')).price).toBe(127.53);
    price = 141.22;
    expect((await lookupMarketQuoteUncached('NVDA')).price).toBe(141.22);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  describe('a symbol with no listing, kept apart from a source that did not answer', () => {
    const notFound = () =>
      new Response(JSON.stringify({ chart: { result: null, error: { code: 'Not Found', description: 'No data found, symbol may be delisted' } } }), { status: 404 });
    /** Stands in for the price source: answers each symbol asked for, and keeps the symbols in the order asked. */
    const source = (answer: (symbol: string) => Response) => {
      const asked: string[] = [];
      vi.stubGlobal('fetch', async (url: string) => {
        const symbol = decodeURIComponent(String(url).split('/chart/')[1]!.split('?')[0]!);
        asked.push(symbol);
        return answer(symbol);
      });
      return asked;
    };

    it('says so when the source answers that it has nothing under the symbol, as typed and as an ASX code', async () => {
      const asked = source(notFound);
      const quote = await lookupMarketQuote('ZZZZ');
      expect(quote.valid).toBe(false);
      expect(quote.notFound).toBe(true);
      expect(new Set(asked)).toEqual(new Set(['ZZZZ', 'ZZZZ.AX']));
    });

    it('says so for a symbol that already names its market, from the one answer', async () => {
      source(notFound);
      expect((await lookupMarketQuote('ZZZ.AX')).notFound).toBe(true);
    });

    it.each([429, 500, 502, 503])('does not call a %i from the source a missing listing', async (status) => {
      source(() => new Response('not now', { status }));
      const quote = await lookupMarketQuote('CBA.AX');
      expect(quote.valid).toBe(false);
      expect(quote.notFound).toBeUndefined();
    });

    it('does not call a request that timed out, or never left, a missing listing', async () => {
      source(() => {
        throw new Error('The operation timed out.');
      });
      const quote = await lookupMarketQuote('CBA.AX');
      expect(quote.valid).toBe(false);
      expect(quote.notFound).toBeUndefined();
    });

    it('needs every answer: not found as typed, with no answer for the ASX code, is not a missing listing', async () => {
      source((symbol) => (symbol.endsWith('.AX') ? new Response('not now', { status: 503 }) : notFound()));
      const quote = await lookupMarketQuote('CBA');
      expect(quote.valid).toBe(false);
      expect(quote.notFound).toBeUndefined();
    });

    it('nor is no answer as typed, with the ASX code not found', async () => {
      source((symbol) => (symbol.endsWith('.AX') ? notFound() : new Response('not now', { status: 503 })));
      const quote = await lookupMarketQuote('CBA');
      expect(quote.valid).toBe(false);
      expect(quote.notFound).toBeUndefined();
    });

    it('still finds an ASX name typed without .AX once the bare symbol is not found', async () => {
      source((symbol) => (symbol === 'CBA.AX' ? new Response(yahooBody('CBA.AX', 150)) : notFound()));
      const quote = await lookupMarketQuote('CBA');
      expect(quote.valid).toBe(true);
      expect(quote.price).toBe(150);
      expect(quote.notFound).toBeUndefined();
    });

    it('makes no claim about a symbol it never asked the source for', async () => {
      const asked = source(notFound);
      for (const lookup of [lookupMarketQuote, lookupMarketQuoteUncached]) {
        const quote = await lookup('ZZ$Z');
        expect(quote.valid).toBe(false);
        expect(quote.notFound).toBeUndefined();
      }
      expect(asked).toEqual([]);
    });

    it('never keeps a not-found answer, so a name that lists later is found', async () => {
      let listed = false;
      source(() => (listed ? new Response(yahooBody('NEWCO', 12)) : notFound()));
      expect((await lookupMarketQuote('NEWCO')).notFound).toBe(true);
      listed = true;
      const quote = await lookupMarketQuote('NEWCO');
      expect(quote.valid).toBe(true);
      expect(quote.price).toBe(12);
    });
  });

  describe('the answer must be for the stock that was asked', () => {
    const LIVE_AT = Date.parse('2026-12-23T21:00:01Z') / 1000;
    const answer = (meta: Record<string, unknown>, closes: Array<[number, number | null]> = []) =>
      Response.json({ chart: { result: [{
        meta: { currency: 'USD', exchangeTimezoneName: 'America/New_York', longName: 'Example Company', ...meta },
        timestamp: closes.map(([at]) => at),
        indicators: { quote: [{ close: closes.map(([, close]) => close) }] },
      }] } });
    /** Answers by symbol and by range, and keeps what was asked. */
    const source = (reply: (symbol: string, range: string) => Response) => {
      const asked: string[] = [];
      vi.stubGlobal('fetch', async (url: string) => {
        const { pathname, searchParams } = new URL(String(url));
        const symbol = decodeURIComponent(pathname.split('/chart/')[1]!);
        const range = searchParams.get('range')!;
        asked.push(`${symbol} ${range}`);
        return reply(symbol, range);
      });
      return asked;
    };

    it.each([429, 503])('a US ticker the source did not answer for (%i) never becomes the ASX company with the same code', async (status) => {
      const asked = source((symbol) => (symbol === 'ALL.AX'
        ? answer({ symbol: 'ALL.AX', currency: 'AUD', regularMarketPrice: 61, regularMarketTime: LIVE_AT })
        : new Response('not now', { status })));
      for (const lookup of [lookupMarketQuote, lookupMarketQuoteUncached]) {
        expect(await lookup('ALL')).toMatchObject({ valid: false, symbol: 'ALL', price: null });
      }
      expect(asked.filter((ask) => ask.startsWith('ALL.AX'))).toEqual([]);
    });

    it('nor when the request timed out', async () => {
      source((symbol) => {
        if (symbol === 'ALL.AX') return answer({ symbol, currency: 'AUD', regularMarketPrice: 61, regularMarketTime: LIVE_AT });
        throw new Error('The operation timed out.');
      });
      expect((await lookupMarketQuote('ALL')).valid).toBe(false);
    });

    it('refuses a price that comes back under another symbol, and does not keep it', async () => {
      source(() => answer({ symbol: 'OTHER', regularMarketPrice: 12, regularMarketTime: LIVE_AT }));
      const quote = await lookupMarketQuote('NEWCO');
      expect(quote).toMatchObject({ valid: false, price: null });
      expect(quote.notFound).toBeUndefined();
      expect(await cacheGet('quote:NEWCO')).toBeFalsy();
    });

    it('refuses an ASX name priced in another currency', async () => {
      source((symbol) => answer({ symbol, currency: 'USD', regularMarketPrice: 38, regularMarketTime: LIVE_AT }));
      expect(await lookupMarketQuote('BHP.AX')).toMatchObject({ valid: false, price: null });
    });

    it('passes over a price stamped in the future for the last close that has happened', async () => {
      const ahead = Date.now() / 1000 + 86_400;
      source((symbol) => answer({ symbol, regularMarketPrice: 999, regularMarketTime: ahead }, [[LIVE_AT - 23_401, 104], [ahead, 999]]));
      const quote = await lookupMarketQuote('NEWCO');
      expect(quote).toMatchObject({ valid: true, price: 104, sessionDate: '2026-12-23' });
    });

    it('believes a price stamped a few seconds ahead of this clock', async () => {
      source((symbol) => answer({ symbol, regularMarketPrice: 104, regularMarketTime: Math.floor(Date.now() / 1000) + 20 }));
      expect(await lookupMarketQuote('NEWCO')).toMatchObject({ valid: true, price: 104 });
    });

    it('never tells a five-day chart\'s opening reference as yesterday\'s close', async () => {
      // The one-day read failed. The five-day read's own reference is the close before all five days.
      source((symbol, range) => (range === '1d' ? new Response('not now', { status: 429 })
        : answer({ symbol, regularMarketPrice: 104, regularMarketTime: LIVE_AT, chartPreviousClose: 90 }, [[LIVE_AT - 109_801, 103], [LIVE_AT - 23_401, 104]])));
      expect(await lookupMarketQuote('NEWCO')).toMatchObject({ valid: true, price: 104, previousClose: null, changePercent: null });
    });
  });
});
