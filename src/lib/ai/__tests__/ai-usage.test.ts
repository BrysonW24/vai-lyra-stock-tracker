/**
 * Live telemetry for every AI call the app makes (src/lib/ai/usage.ts): numbers only, in the daily
 * rollup the worker lane writes too (workers/stock_scanner/ai_usage.py).
 *
 * The shared store is played by a small in-memory Redis, so what a call writes is read back the way
 * /ai-ops reads it. The real free pool and the real askModel() run against a stand-in provider, so
 * these show the calls are recorded where the app makes them, not only that the helpers work.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const redis = vi.hoisted(() => ({
  configured: true,
  failing: false,
  hashes: new Map<string, Map<string, number>>(),
  sets: new Map<string, Set<string>>(),
  ttl: new Map<string, number>(),
  commands: [] as (string | number)[][],
}));
const sent = vi.hoisted(() => ({ replies: [] as Array<string | Error>, models: [] as string[] }));

vi.mock('@/lib/cache', () => ({
  sharedStoreConfigured: () => redis.configured,
  storePrefix: () => 'lyra:',
  upstashCommand: async () => null,
  upstashPipeline: async (commands: (string | number)[][]) => {
    if (!redis.configured) return null;
    if (redis.failing) throw new Error('upstash 503');
    return commands.map((cmd) => {
      redis.commands.push(cmd);
      const [op, key, a, b] = cmd as [string, string, string | number, string | number];
      if (op === 'HINCRBY') {
        const hash = redis.hashes.get(key) ?? new Map<string, number>();
        hash.set(String(a), (hash.get(String(a)) ?? 0) + Number(b));
        redis.hashes.set(key, hash);
        return hash.get(String(a));
      }
      if (op === 'SADD') {
        const set = redis.sets.get(key) ?? new Set<string>();
        set.add(String(a));
        redis.sets.set(key, set);
        return 1;
      }
      if (op === 'EXPIRE') {
        redis.ttl.set(key, Number(a));
        return 1;
      }
      if (op === 'SMEMBERS') return [...(redis.sets.get(key) ?? [])];
      if (op === 'HGETALL') return [...(redis.hashes.get(key) ?? new Map())].flat();
      return null;
    });
  },
}));
vi.mock('@/lib/ai/pool-tally', () => ({ countPool: async () => {} }));
vi.mock('@/lib/ai/gateway', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/ai/gateway')>();
  return {
    ...real,
    complete: vi.fn(async (req: { provider: string; model?: string }) => {
      sent.models.push(`${req.provider}:${req.model}`);
      const next = sent.replies.shift() ?? '';
      if (next instanceof Error) throw next;
      return { text: next, provider: req.provider, model: req.model ?? 'their-model', usage: { inputTokens: 900, outputTokens: 80 }, costUsd: null };
    }),
  };
});
vi.mock('@/lib/ai/audit', () => ({ recordAiRun: vi.fn(async () => {}), hashInput: () => 'h' }));
vi.mock('@/lib/ai/budget-tracker', () => ({ chargeHostedBudgetShared: vi.fn(async () => ({ decision: 'allow' })) }));

import { bucketPercentile, callFields, countAiOutcome, failureLabel, latencyBucket, loadAiUsage, recordAiCall, summariseUsage, sydneyDay, usageKey } from '../usage';
import { completeFromPool, resetFreePoolForTests } from '../free-pool';
import { askModel, type PromptSpec } from '../model';
import { answerWith } from '../answer';
import { ProviderHttpError } from '../gateway';
import { withTraceLabels } from '../langfuse/labels';
import { resetRateLimits } from '@/lib/ratelimit';

/** 13 Dec 2026, 1:30am in Sydney and still 12 Dec in UTC: the rollup files it under Sydney's day. */
const NOW = Date.parse('2026-12-12T14:30:00Z');
/** The writes are not waited for by the code that makes them; let them land. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const line = async (component: string, model: string) => (await loadAiUsage(1)).lines.find((l) => l.component === component && l.model === model);

const SPEC: PromptSpec<{ fact: string }, string> = {
  feature: 'research_analyst',
  promptVersion: 'ai-usage-test-v1',
  words: { fact: 'engine' },
  maxTokens: 50,
  budgetTokens: 50,
  render: ({ fact }) => ({ system: 'sys', prompt: fact }),
  check: (text) => (text.includes('good') ? { status: 'ok', value: text, audited: text } : { status: 'validation_failed', reason: 'invalid', audited: text, errors: ['invalid'] }),
};
const POOL = { provider: 'openai' as const, apiKey: '', source: 'free_pool' as const };

beforeEach(() => {
  redis.configured = true;
  redis.failing = false;
  redis.hashes.clear();
  redis.sets.clear();
  redis.ttl.clear();
  redis.commands = [];
  sent.replies = [];
  sent.models = [];
  vi.stubEnv('GROQ_API_KEY', 'groq-free');
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', '');
  vi.stubEnv('OPENROUTER_API_KEY', '');
  vi.stubEnv('LYRA_FREE_POOL', 'groq:first-model,groq:second-model');
  vi.stubEnv('VERCEL', '');
  resetFreePoolForTests();
  resetRateLimits();
});
afterEach(() => vi.unstubAllEnvs());

describe('what one call adds', () => {
  it('counts the call, its outcome, its time bucket and its tokens, and leaves zero fields out', () => {
    expect(callFields({ component: 'chat', provider: 'groq', model: 'm', ok: true, latencyMs: 2_400, tokensIn: 900, tokensOut: 80 })).toEqual({
      calls: 1, ok: 1, latency_ms: 2_400, tokens_in: 900, tokens_out: 80, lat_3s: 1,
    });
    expect(callFields({ component: 'chat', provider: 'groq', model: 'm', ok: false, reason: 'provider_rate_limited', latencyMs: 300 })).toEqual({
      calls: 1, failed: 1, latency_ms: 300, lat_1s: 1, rate_limited: 1,
    });
    expect(callFields({ component: 'chat', provider: 'groq', model: 'm', ok: false, reason: 'timeout', latencyMs: 40_000 })).toMatchObject({ timeout: 1, lat_over: 1 });
  });

  it('puts a call in the first bucket it fits', () => {
    expect([999, 1_000, 1_001, 3_000, 9_999, 30_000, 30_001].map(latencyBucket)).toEqual(['lat_1s', 'lat_1s', 'lat_3s', 'lat_3s', 'lat_10s', 'lat_30s', 'lat_over']);
  });

  it('tells a timeout apart from other failures', () => {
    const abort = new Error('The operation was aborted');
    abort.name = 'AbortError';
    expect(failureLabel(abort, 'provider_unavailable')).toBe('timeout');
    expect(failureLabel(new Error('request timed out after 20s'), 'provider_unavailable')).toBe('timeout');
    expect(failureLabel(new Error('upstream 500'), 'provider_unavailable')).toBe('provider_unavailable');
  });
});

describe('the daily rollup', () => {
  it("files a call under Sydney's day, expires it in 30 days, and reads it back", async () => {
    await recordAiCall({ component: 'chat', provider: 'groq', model: 'openai/gpt-oss-120b', ok: true, latencyMs: 800, tokensIn: 1_000, tokensOut: 100 }, NOW);
    await recordAiCall({ component: 'chat', provider: 'groq', model: 'openai/gpt-oss-120b', ok: false, reason: 'provider_rate_limited', latencyMs: 200 }, NOW);
    expect(sydneyDay(NOW)).toBe('2026-12-13');
    const key = usageKey('2026-12-13', 'chat', 'groq', 'openai/gpt-oss-120b');
    expect(key).toBe('lyra:ai-usage:2026-12-13:chat:groq:openai/gpt-oss-120b');
    expect(redis.ttl.get(key)).toBe(2_592_000);
    expect(redis.sets.get('lyra:ai-usage:index:2026-12-13')).toEqual(new Set(['chat|groq|openai/gpt-oss-120b']));

    const report = await loadAiUsage(7, NOW);
    expect(report).toMatchObject({ configured: true, partial: false, days: 7 });
    expect(report.lines).toEqual([
      expect.objectContaining({ component: 'chat', provider: 'groq', model: 'openai/gpt-oss-120b', calls: 2, ok: 1, failed: 1, rateLimited: 1, tokensIn: 1_000, tokensOut: 100, meanMs: 500, p50: '1s', p95: '1s' }),
    ]);
  });

  it('adds days together and orders the busiest first', () => {
    const lines = summariseUsage([
      { member: 'chat|groq|a', fields: { calls: 1, ok: 1, lat_1s: 1 } },
      { member: 'daily_read|groq|b', fields: { calls: 3, ok: 2, failed: 1, lat_10s: 3 } },
      { member: 'chat|groq|a', fields: { calls: 2, ok: 2, lat_30s: 2 } },
    ]);
    // A tie on calls goes by feature name.
    expect(lines.map((l) => [l.component, l.calls])).toEqual([['chat', 3], ['daily_read', 3]]);
    expect(lines.find((l) => l.component === 'chat')).toMatchObject({ calls: 3, ok: 3, p50: '30s', p95: '30s' });
  });

  it('estimates the percentiles from the buckets', () => {
    expect(bucketPercentile({ lat_1s: 18, lat_3s: 1, lat_30s: 1 }, 50)).toBe('1s');
    expect(bucketPercentile({ lat_1s: 18, lat_3s: 1, lat_30s: 1 }, 95)).toBe('3s');
    expect(bucketPercentile({ lat_over: 1 }, 50)).toBe('30s+');
    expect(bucketPercentile({}, 50)).toBeNull();
  });

  it('keeps a pipe or a space in a name from breaking the index', async () => {
    await recordAiCall({ component: 'chat', provider: 'groq', model: 'odd|model id', ok: true, latencyMs: 10 }, NOW);
    expect([...(redis.sets.get('lyra:ai-usage:index:2026-12-13') ?? [])]).toEqual(['chat|groq|odd_model_id']);
  });
});

describe('telemetry never costs an answer', () => {
  it('writes nothing and reads as not kept when there is no shared store', async () => {
    redis.configured = false;
    await recordAiCall({ component: 'chat', provider: 'groq', model: 'm', ok: true, latencyMs: 10 }, NOW);
    expect(redis.commands).toEqual([]);
    expect(await loadAiUsage(7, NOW)).toEqual({ configured: false, days: 7, lines: [], partial: false });
  });

  it('swallows a store that fails, and says the read is partial', async () => {
    redis.failing = true;
    await expect(recordAiCall({ component: 'chat', provider: 'groq', model: 'm', ok: true, latencyMs: 10 }, NOW)).resolves.toBeUndefined();
    await expect(countAiOutcome('chat', 'groq', 'm', 'guard_cut', NOW)).resolves.toBeUndefined();
    expect(await loadAiUsage(7, NOW)).toMatchObject({ configured: true, lines: [], partial: true });
  });

  it('still answers the reader when every telemetry write fails', async () => {
    redis.failing = true;
    sent.replies = ['a good answer'];
    expect(await askModel(SPEC, { fact: 'x' }, { creds: POOL, identity: 'reader-1' })).toMatchObject({ ok: true, value: 'a good answer' });
  });
});

describe('where the app makes its calls', () => {
  it('the free pool records each model it asks, under the feature that asked', async () => {
    sent.replies = [new ProviderHttpError('openai', 429, 30), 'an answer'];
    // The feature comes from the labels the caller sets for tracing, the way the circle chat sets them.
    const out = await withTraceLabels({ component: 'circle_chat' }, () => completeFromPool({ system: 's', prompt: 'p', maxTokens: 10 }));
    expect(out.ok).toBe(true);
    await settle();
    expect(await line('circle_chat', 'first-model')).toMatchObject({ calls: 1, failed: 1, rateLimited: 1 });
    // The second model answered after the first could not: counted as the next model answering.
    expect(await line('circle_chat', 'second-model')).toMatchObject({ calls: 1, ok: 1, fellNext: 1, tokensIn: 900, tokensOut: 80 });
  });

  it('a call that names no feature is filed under other', async () => {
    sent.replies = ['an answer'];
    await completeFromPool({ system: 's', prompt: 'p', maxTokens: 10 });
    await settle();
    expect(await line('other', 'first-model')).toMatchObject({ calls: 1, ok: 1 });
  });

  it('askModel files the call under its feature and counts an answer the check cut, then the next model that answered', async () => {
    sent.replies = ['not json', 'a good answer'];
    const reply = await askModel(SPEC, { fact: 'x' }, { creds: POOL, identity: 'reader-1', retryNextPoolModel: true });
    expect(reply).toMatchObject({ ok: true, model: 'second-model' });
    await settle();
    expect(await line('research_analyst', 'first-model')).toMatchObject({ calls: 1, ok: 1, guardCut: 1 });
    expect(await line('research_analyst', 'second-model')).toMatchObject({ calls: 1, ok: 1, fellNext: 1 });
  });

  it('askModel counts figures-only when no model answer could be shown', async () => {
    sent.replies = ['not json'];
    const reply = await askModel(SPEC, { fact: 'x' }, { creds: POOL, identity: 'reader-1' });
    expect(reply.ok).toBe(false);
    await settle();
    expect(await line('research_analyst', 'first-model')).toMatchObject({ calls: 1, guardCut: 1, fellFigures: 1 });
  });

  it("files a reader's own key under one name, so an unusual model id cannot point at one reader", async () => {
    sent.replies = ['an answer'];
    const own = { provider: 'openai', apiKey: 'reader-own-key', model: 'ft:gpt-4o-mini:acme::abc123', source: 'user' } as const;
    await withTraceLabels({ component: 'chat' }, () => answerWith(own, 'reader-1', { system: 's', prompt: 'p', maxTokens: 10, budgetTokens: 10 }));
    await settle();
    const lines = (await loadAiUsage(1)).lines;
    expect(lines).toEqual([expect.objectContaining({ component: 'chat', provider: 'openai', model: 'own-key', calls: 1, ok: 1 })]);
    expect(JSON.stringify(redis.commands)).not.toContain('acme');
  });
});
