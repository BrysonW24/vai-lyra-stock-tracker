import { describe, expect, it } from 'vitest';
import { memoryLine, readMemory, writeMemory } from '../memory';

const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('memory', () => {
  it('reads "not on" as not on, not as an error', async () => {
    expect(await readMemory(answer(200, { ok: true, ready: false, facts: [] }))).toEqual({ status: 'off' });
    expect(await readMemory(answer(404, {}))).toEqual({ status: 'off' });
    expect(await readMemory(answer(500, { ok: false }))).toEqual({ status: 'unavailable' });
  });

  it('posts a fact and deletes by id or all', async () => {
    const calls: string[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push(`${init.method} ${url} ${init.body as string}`);
      return new Response('{"ok":true}');
    }) as typeof fetch;
    await writeMemory({ fact: 'I hold for years' }, fetcher);
    await writeMemory({ id: 'a' }, fetcher);
    await writeMemory({ all: true }, fetcher);
    expect(calls).toEqual([
      'POST /api/memory {"fact":"I hold for years"}',
      'DELETE /api/memory {"id":"a"}',
      'DELETE /api/memory {"all":true}',
    ]);
  });

  it('says where a fact came from and when it lapses', () => {
    const fact = { id: 'a', fact: 'x', source: 'chat' as const, createdAt: '2026-12-01T09:00:00Z', expiresAt: '2027-03-01T09:00:00Z' };
    expect(memoryLine(fact)).toBe('Told to Lyra in chat on 2026-12-01, forgotten after 2027-03-01');
    expect(memoryLine({ ...fact, source: 'settings', expiresAt: null })).toBe('Added in settings on 2026-12-01');
  });
});
