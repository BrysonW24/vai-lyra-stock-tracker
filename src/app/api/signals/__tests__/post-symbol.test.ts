import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as signal } from '@/app/api/signals/route';
import { POST as prices } from '@/app/api/trades/prices/route';

const post = (path: string, body: string) => new NextRequest(`http://localhost${path}`, { method: 'POST', body });

afterEach(() => vi.unstubAllGlobals());

/** The ticker arrives in the body and is held to the same rules as in the address. */
describe.each([
  ['/api/signals', signal],
  ['/api/trades/prices', prices],
])('POST %s', (path, route) => {
  it.each(['', 'not json', '{}', '{"symbol":5}', '{"symbol":"../etc"}'])('refuses %j without asking Yahoo', async (body) => {
    const yahoo = vi.fn();
    vi.stubGlobal('fetch', yahoo);
    expect((await route(post(path, body))).status).toBe(400);
    expect(yahoo).not.toHaveBeenCalled();
  });
});

describe('POST /api/trades/prices', () => {
  it('asks Yahoo for the name in the body', async () => {
    const yahoo = vi.fn(async () => new Response('{}', { status: 404 }));
    vi.stubGlobal('fetch', yahoo);
    expect(await (await prices(post('/api/trades/prices', '{"symbol":"amd"}'))).json()).toEqual({ ok: true, series: null });
    expect(String((yahoo.mock.calls[0] as unknown[])[0])).toContain('/chart/AMD?');
  });
});
