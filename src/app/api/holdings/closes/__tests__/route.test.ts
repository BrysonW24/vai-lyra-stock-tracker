import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/lib/market/daily-closes', async (original) => ({ ...(await original<typeof import('@/lib/market/daily-closes')>()), readDailyCloses: read }));

import { POST } from '../route';

const series = { dates: ['2026-12-22', '2026-12-23'], closes: [100, 101] };
const ask = (body: unknown) => POST(new NextRequest('http://localhost/api/holdings/closes', { method: 'POST', body: JSON.stringify(body) }));

beforeEach(() => {
  read.mockReset();
  read.mockImplementation(async (symbol: string) => (symbol === 'NOBARS' ? null : series));
});

describe('daily closes by ticker', () => {
  it('answers for each ticker asked, once, and says null where the source had nothing', async () => {
    const reply = await ask({ symbols: ['nvda', 'NVDA', 'NOBARS'], range: '5y' });
    expect(await reply.json()).toEqual({ closes: { NVDA: series, NOBARS: null } });
    expect(read.mock.calls).toEqual([['NVDA', '5y'], ['NOBARS', '5y']]);
    expect(reply.headers.get('cache-control')).toBe('private, no-store');
  });

  it('never asks about a retired symbol', async () => {
    // ANSS is retired by hand, so this holds with no database.
    const reply = await ask({ symbols: ['ANSS', 'MSFT'] });
    expect(read.mock.calls.map(([symbol]) => symbol)).toEqual(['MSFT']);
    expect(Object.keys((await reply.json()).closes)).toEqual(['MSFT']);
  });

  it('reads one year unless five are asked for by name', async () => {
    await ask({ symbols: ['MSFT'] });
    await ask({ symbols: ['MSFT'], range: '50y' });
    expect(read.mock.calls.map(([, range]) => range)).toEqual(['1y', '1y']);
  });

  it('drops what is not a ticker, and answers an empty or broken request with no closes', async () => {
    expect(await (await ask({ symbols: ['../etc', 42, 'BHP.AX'] })).json()).toEqual({ closes: { 'BHP.AX': series } });
    expect(await (await ask({})).json()).toEqual({ closes: {} });
    expect(await (await POST(new NextRequest('http://localhost/api/holdings/closes', { method: 'POST', body: 'not json' }))).json()).toEqual({ closes: {} });
  });

  it('answers for thirty tickers at most in one request', async () => {
    await ask({ symbols: Array.from({ length: 40 }, (_, place) => `T${place}`) });
    expect(read).toHaveBeenCalledTimes(30);
  });
});
