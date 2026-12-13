/**
 * The scout card's AI read answers from the reader's own key or the FREE POOL of open models - never a
 * key Lyra pays for, whoever the reader is. A pool read the guard refuses gets one more pool model; if
 * that fails too the card keeps its deterministic template and the reason says why.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

vi.mock('@/lib/api/ai-guard', () => ({ guardAiRoute: vi.fn() }));
vi.mock('@/lib/ai/model', () => ({ askModel: vi.fn() }));
vi.mock('@/lib/cache', () => ({
  cacheGet: vi.fn(async () => null),
  cacheSet: vi.fn(async () => {}),
  sharedStoreConfigured: () => false,
  upstashCommand: async () => null,
}));
const scoutRow = {
  id: 'idea-1',
  title: 'Sample Robotics Co: repeated mentions',
  origin: 'scout',
  user_id: null,
  confidence: 0.6,
  evidence: [{ title: 'Sample Robotics Co opens a second plant', sourceName: 'Example Wire' }],
};
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: scoutRow, error: null }) }) }) }),
  })),
}));

import { POST } from '../route';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { askModel } from '@/lib/ai/model';
import { cacheSet } from '@/lib/cache';

const post = async (ai: Record<string, unknown>, guard: { authenticated: boolean; aiIncluded: boolean }) => {
  (guardAiRoute as unknown as Mock).mockResolvedValueOnce({ ok: true, identity: 'user:7', body: { ideaId: 'idea-1', ai }, ...guard });
  const res = await POST(new NextRequest('http://localhost/api/community/ideas/brief', { method: 'POST' }));
  return (await res.json()) as Record<string, unknown>;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('OPENAI_API_KEY', 'sk-house');
  vi.stubEnv('GOOGLE_AI_KEY', 'g-house');
  vi.stubEnv('GROQ_API_KEY', 'groq-free');
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', '');
  vi.stubEnv('VERCEL', '');
});
afterEach(() => vi.unstubAllEnvs());

describe('scout brief on the free pool', () => {
  it('sends an entitled, signed-in reader with no key of their own to the pool, with no house key behind it', async () => {
    (askModel as unknown as Mock).mockResolvedValue({ ok: true, value: 'The reports describe a second plant.', via: 'free_pool' });
    const json = await post({ mode: 'hosted', provider: 'openai', apiKey: '' }, { authenticated: true, aiIncluded: true });
    expect(json).toMatchObject({ ok: true, text: 'The reports describe a second plant.' });
    const [, , asker] = (askModel as unknown as Mock).mock.calls[0];
    expect(asker.creds.source).toBe('free_pool');
    expect(asker.creds.houseFallback).toBeUndefined();
    expect(asker.creds.apiKey).toBe('');
    expect(asker).toMatchObject({ identity: 'user:7', retryNextPoolModel: true });
    // A pool read is Lyra's chosen chain, so it is shared with every viewer.
    expect(cacheSet).toHaveBeenCalled();
  });

  it('answers a signed-out reader on any provider from the pool', async () => {
    (askModel as unknown as Mock).mockResolvedValue({ ok: true, value: 'A read.', via: 'free_pool' });
    for (const provider of ['openai', 'google', 'anthropic', 'openrouter', 'xai']) {
      await post({ provider, apiKey: '' }, { authenticated: false, aiIncluded: false });
    }
    const sources = (askModel as unknown as Mock).mock.calls.map(([, , asker]) => asker.creds.source);
    expect(sources).toEqual(['free_pool', 'free_pool', 'free_pool', 'free_pool', 'free_pool']);
  });

  it("says no_key - and never reaches the house key - when there is no pool and no reader's key", async () => {
    vi.stubEnv('GROQ_API_KEY', '');
    const json = await post({ provider: 'openai', apiKey: '' }, { authenticated: true, aiIncluded: true });
    expect(json).toEqual({ ok: false, reason: 'no_key' });
    expect(askModel).not.toHaveBeenCalled();
  });

  it("uses the reader's own key, and keeps that read to them", async () => {
    (askModel as unknown as Mock).mockResolvedValue({ ok: true, value: 'Their read.', via: 'user' });
    await post({ provider: 'anthropic', apiKey: 'reader-key' }, { authenticated: false, aiIncluded: false });
    const [, , asker] = (askModel as unknown as Mock).mock.calls[0];
    expect(asker.creds).toMatchObject({ source: 'user', apiKey: 'reader-key' });
    expect(cacheSet).not.toHaveBeenCalled();
  });

  it('keeps the template and says why when the pool read fails its guard twice', async () => {
    (askModel as unknown as Mock).mockResolvedValue({ ok: false, failed: 'check', reason: 'guardrail_block: advice', via: 'free_pool' });
    const json = await post({ provider: 'openai', apiKey: '' }, { authenticated: false, aiIncluded: false });
    expect(json).toEqual({ ok: false, reason: 'guardrail' });
    expect(cacheSet).not.toHaveBeenCalled();
  });

  it("passes the pool's own reasons through when it cannot answer", async () => {
    (askModel as unknown as Mock).mockResolvedValue({ ok: false, failed: 'model', reason: 'free_limit', via: 'free_pool' });
    const json = await post({ provider: 'openai', apiKey: '' }, { authenticated: false, aiIncluded: false });
    expect(json).toEqual({ ok: false, reason: 'free_limit' });
  });
});
