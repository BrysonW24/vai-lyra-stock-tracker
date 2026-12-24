/** The browser's shared read of daily closes: tickers only, no session, one request a book. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestHoldingCloses } from '@/lib/request-holding-closes';

const series = { dates: ['2026-12-22', '2026-12-23'], closes: [100, 101] };
const sent: Array<{ url: string; init: RequestInit }> = [];

function answer(reply: (symbols: string[]) => Response) {
  sent.length = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return reply((JSON.parse(String(init.body)) as { symbols: string[] }).symbols);
  });
}
const closesFor = (symbols: string[]) => Response.json({ closes: Object.fromEntries(symbols.map((symbol) => [symbol, series])) });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the read of daily closes', () => {
  it('sends the tickers and the range in the body, with no session and nothing about the holding', async () => {
    answer(closesFor);
    expect(await requestHoldingCloses('AMD,NVDA', '1y')).toEqual({ AMD: series, NVDA: series });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe('/api/holdings/closes');
    expect(sent[0]!.init).toMatchObject({ method: 'POST', credentials: 'omit' });
    expect(JSON.parse(String(sent[0]!.init.body))).toEqual({ symbols: ['AMD', 'NVDA'], range: '1y' });
  });

  it('is shared: the same book and range is asked for once, a longer range is its own read', async () => {
    answer(closesFor);
    await requestHoldingCloses('MSFT', '1y');
    await requestHoldingCloses('MSFT', '1y');
    expect(sent).toHaveLength(1);
    await requestHoldingCloses('MSFT', '5y');
    expect(sent).toHaveLength(2);
  });

  it('asks in batches of thirty and joins the answers', async () => {
    answer(closesFor);
    const names = Array.from({ length: 31 }, (_, place) => `B${place}`);
    const closes = await requestHoldingCloses(names.join(','), '1y');
    expect(sent.map((request) => (JSON.parse(String(request.init.body)) as { symbols: string[] }).symbols.length)).toEqual([30, 1]);
    expect(Object.keys(closes!)).toHaveLength(31);
  });

  it('asks again after a few minutes when a day in the answer was still trading, and after half an hour when none was', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-24T04:00:00Z'));
    answer((symbols) => Response.json({ closes: Object.fromEntries(symbols.map((symbol) => [symbol, { ...series, lastDayFinished: symbol !== 'OPEN.AX' }])) }));
    await requestHoldingCloses('OPEN.AX,SHUT', '1y');
    await requestHoldingCloses('DONE', '1y');
    expect(sent).toHaveLength(2);
    // Four minutes on, both answers are still the ones kept.
    vi.setSystemTime(new Date('2026-12-24T04:04:00Z'));
    await requestHoldingCloses('OPEN.AX,SHUT', '1y');
    await requestHoldingCloses('DONE', '1y');
    expect(sent).toHaveLength(2);
    // Ten minutes on, the book with a day still trading is read again; the finished one is not.
    vi.setSystemTime(new Date('2026-12-24T04:10:00Z'));
    await requestHoldingCloses('OPEN.AX,SHUT', '1y');
    await requestHoldingCloses('DONE', '1y');
    expect(sent).toHaveLength(3);
    // Forty minutes on, the finished one is read again too.
    vi.setSystemTime(new Date('2026-12-24T04:40:00Z'));
    await requestHoldingCloses('DONE', '1y');
    expect(sent).toHaveLength(4);
  });

  it('gives nothing when a read fails, and asks again next time', async () => {
    answer(() => new Response('no', { status: 503 }));
    expect(await requestHoldingCloses('TSM', '1y')).toBeNull();
    answer(closesFor);
    expect(await requestHoldingCloses('TSM', '1y')).toEqual({ TSM: series });
    expect(sent).toHaveLength(1);
  });
});
