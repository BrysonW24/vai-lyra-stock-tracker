import { afterEach, describe, expect, it, vi } from 'vitest';
import { syncAccountProfile } from '@/lib/sync-onboarding';

afterEach(() => vi.unstubAllGlobals());

describe('account sync sends the browser zone', () => {
  it('adds the reader\'s zone when the caller sent none, and keeps one the caller chose', async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) => { bodies.push(JSON.parse(init!.body as string)); return { ok: true, json: async () => ({}) }; }));
    await syncAccountProfile({ displayName: 'A' });
    await syncAccountProfile({ displayName: 'A', timezone: 'Pacific/Auckland' });
    expect(typeof bodies[0].timezone).toBe('string');
    expect(bodies[1].timezone).toBe('Pacific/Auckland');
  });
});
