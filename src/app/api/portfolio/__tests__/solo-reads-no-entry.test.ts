import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import { POST as addHolding } from '@/app/api/portfolio/route';
import { POST as recordTrade } from '@/app/api/trades/route';
import { POST as watchName } from '@/app/api/watchlist/route';

// /privacy says an entry confirmed in the chat reaches a Solo server that does not read or keep it.
beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
  vi.stubEnv('SUPABASE_URL', '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
});
afterEach(() => vi.unstubAllEnvs());

describe.each([
  ['/api/portfolio', addHolding],
  ['/api/trades', recordTrade],
  ['/api/watchlist', watchName],
])('POST %s without a database', (_path, post) => {
  it('answers without reading what was sent', async () => {
    const read = vi.fn();
    const request = { json: read, text: read, formData: read, arrayBuffer: read, blob: read, get body() { return read(); } };
    const answer = await (await post(request as unknown as NextRequest)).json();
    expect(answer).toMatchObject({ ok: false, demo: true });
    expect(read).not.toHaveBeenCalled();
  });
});
