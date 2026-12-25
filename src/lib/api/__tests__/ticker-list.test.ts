/** The two open lookups by ticker: what they take, what they refuse, and that a refusal asks no price source. */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { closes, actions } = vi.hoisted(() => ({ closes: vi.fn(), actions: vi.fn() }));
vi.mock('@/lib/market/daily-closes', async (original) => ({ ...(await original<typeof import('@/lib/market/daily-closes')>()), readDailyCloses: closes }));
vi.mock('@/lib/market/corporate-actions', () => ({ readHoldingActions: actions }));
vi.mock('@/lib/ratelimit', async (original) => ({ ...(await original<typeof import('@/lib/ratelimit')>()), rateLimitShared: async () => ({ allowed: true }) }));

import { POST as readActions } from '@/app/api/holdings/actions/route';
import { POST as readCloses } from '@/app/api/holdings/closes/route';
import { TICKER_LIST_BYTES } from '@/lib/api/ticker-list';

const lookups = [
  { name: 'daily closes', send: readCloses, asked: () => closes.mock.calls.map(([symbol]) => symbol), empty: { closes: {} } },
  { name: 'dividends and splits', send: readActions, asked: () => actions.mock.calls.flatMap(([symbols]) => symbols), empty: { actions: {} } },
];
const ask = (body: BodyInit) => new NextRequest('http://lyra.test/api/holdings', { method: 'POST', body, ...(body instanceof ReadableStream ? { duplex: 'half' as const } : {}) });
const list = (symbols: unknown) => ask(JSON.stringify({ symbols }));
const longest = (count: number) => Array.from({ length: count }, (_, n) => `LONGCOD${String(n).padStart(2, '0')}.AX`);

beforeEach(() => {
  closes.mockReset().mockResolvedValue(null);
  actions.mockReset().mockResolvedValue({});
});

describe.each(lookups)('$name', ({ send, asked, empty }) => {
  it('answers for thirty of the longest tickers with most of the room to spare', async () => {
    expect(JSON.stringify({ symbols: longest(30) }).length).toBeLessThan(TICKER_LIST_BYTES / 8);
    expect((await send(list(longest(30)))).status).toBe(200);
    expect(asked()).toEqual(longest(30));
  });

  it('reads the first thirty of a longer list rather than refusing it', async () => {
    const response = await send(list(Array.from({ length: 400 }, (_, n) => `T${n}`)));
    expect(response.status).toBe(200);
    expect(asked()).toEqual(Array.from({ length: 30 }, (_, n) => `T${n}`));
  });

  it('refuses an oversized list sent in pieces, stops reading it, and asks no source', async () => {
    let sent = 0;
    const response = await send(ask(new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent >= 1_000) return controller.close();
        sent += 1;
        controller.enqueue(new Uint8Array(1_000).fill(0x20));
      },
    })));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'That is too many names to look up at once.' });
    expect(sent).toBeLessThan(30);
    expect(asked()).toEqual([]);
  });

  it('asks once for a name sent twice, and leaves out what is not a ticker', async () => {
    await send(list(['nvda', 'NVDA', 42, null, { symbol: 'AAPL' }, '../etc', `${' '.repeat(30)}MSFT`, 'BHP.AX']));
    expect(asked()).toEqual(['NVDA', 'BHP.AX']);
  });

  it.each(['', 'not json', 'null', '[]', '{}', '{"symbols":"NVDA"}'])('answers %j with nothing, as before', async (body) => {
    const response = await send(ask(body));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(empty);
    expect(asked()).toEqual([]);
  });
});
