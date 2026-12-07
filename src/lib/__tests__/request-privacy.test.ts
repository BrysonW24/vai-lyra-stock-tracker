import { afterEach, describe, expect, it, vi } from 'vitest';
import { holdingSplit } from '@/lib/holding-splits';
import { holdingsKey, requestHoldingActions } from '@/lib/request-holding-actions';
import { requestTickerLookup } from '@/lib/request-quote';

afterEach(() => vi.unstubAllGlobals());

const book = Array.from({ length: 31 }, (_, i) => ({ symbol: `S${i}`, purchaseDate: '2023-05-02', quantity: 7, averageBuyPrice: 412.5 }));

describe('what Solo sends about a book', () => {
  it('sends symbols in a body, in batches, with no date, query string or cookie', async () => {
    const fetchMock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify({ actions: {} })));
    vi.stubGlobal('fetch', fetchMock);
    await requestHoldingActions(holdingsKey(book));
    await requestTickerLookup('NVDA');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const [url, init] of fetchMock.mock.calls as unknown as [string, RequestInit][]) {
      expect(url).not.toContain('?');
      expect(init.method).toBe('POST');
      expect(init.credentials).toBe('omit');
      expect(String(init.body)).not.toMatch(/2023|412|purchase|quantity|user|device/);
    }
    const [, first] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(Object.keys(JSON.parse(String(first.body)))).toEqual(['symbols']);
  });

  it('reads a purchase made on a day with no session from the closes already on the device', () => {
    const actions = { splits: [{ date: '2024-06-10', factor: 10, label: '10-for-1' }], closes: { '2023-05-05': 40 } };
    expect(holdingSplit({ purchaseDate: '2023-05-07', averagePrice: 400 }, actions, '2026-12-07')?.state).toBe('before');
  });
});
