/**
 * One retry on the free pool, and only there.
 *
 * A structured answer from a smaller open model fails its schema more often than a large model's. A
 * route may ask that such an answer gets ONE more pool model: the next one in the chain, never the
 * same one, and never a key Lyra pays for - not even when the first credentials carried the open-first
 * house fall-back. These pin the pool's `after` cut and the door's retry around it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => ({ models: [] as string[], replies: [] as string[] }));
const tally = vi.hoisted(() => ({ events: [] as string[] }));

vi.mock('@/lib/cache', () => ({ sharedStoreConfigured: () => true, upstashCommand: async () => null }));
vi.mock('@/lib/ai/pool-tally', () => ({ countPool: async (event: string) => { tally.events.push(event); } }));
vi.mock('@/lib/ai/gateway', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/ai/gateway')>();
  return {
    ...real,
    complete: vi.fn(async (req: { provider: string; model: string }) => {
      sent.models.push(`${req.provider}:${req.model}`);
      const text = sent.replies.shift() ?? '';
      return { text, provider: req.provider, model: req.model, usage: null, costUsd: null };
    }),
  };
});
vi.mock('@/lib/ai/audit', () => ({ recordAiRun: vi.fn(async () => {}), hashInput: () => 'h' }));
vi.mock('@/lib/ai/budget-tracker', () => ({ chargeHostedBudgetShared: vi.fn(async () => ({ decision: 'allow' })) }));

import { completeFromPool, poolHasTargetAfter, resetFreePoolForTests } from '../free-pool';
import { askModel, type PromptSpec } from '../model';
import { recordAiRun } from '../audit';
import { chargeHostedBudgetShared } from '../budget-tracker';
import { resetRateLimits } from '@/lib/ratelimit';

const CHAIN = 'groq:first-model,groq:second-model,groq:third-model';

/** A spec whose check passes only a reply that says "good". */
const SPEC: PromptSpec<{ fact: string }, string> = {
  feature: 'research_analyst',
  promptVersion: 'pool-retry-test-v1',
  words: { fact: 'engine' },
  maxTokens: 50,
  budgetTokens: 50,
  render: ({ fact }) => ({ system: 'sys', prompt: fact }),
  check: (text) => (text.includes('good') ? { status: 'ok', value: text, audited: text } : { status: 'validation_failed', reason: 'invalid', audited: text, errors: ['invalid'] }),
};

const POOL = { provider: 'openai' as const, apiKey: '', source: 'free_pool' as const };

beforeEach(() => {
  vi.stubEnv('GROQ_API_KEY', 'groq-free');
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', '');
  vi.stubEnv('OPENROUTER_API_KEY', '');
  vi.stubEnv('LYRA_FREE_POOL', CHAIN);
  vi.stubEnv('VERCEL', '');
  sent.models = [];
  sent.replies = [];
  tally.events = [];
  resetFreePoolForTests();
  resetRateLimits();
  vi.mocked(recordAiRun).mockClear();
  vi.mocked(chargeHostedBudgetShared).mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe('the pool, started after a given model', () => {
  it('asks only the models after it, in order', async () => {
    sent.replies = ['', 'an answer'];
    const out = await completeFromPool({ system: 's', prompt: 'p', maxTokens: 10, after: 'groq:first-model' });
    expect(sent.models).toEqual(['groq:second-model', 'groq:third-model']);
    expect(out).toMatchObject({ ok: true, target: 'groq:third-model' });
  });

  it('asks nobody, and counts nothing, when nothing comes after it', async () => {
    const out = await completeFromPool({ system: 's', prompt: 'p', maxTokens: 10, after: 'groq:third-model' });
    expect(out).toMatchObject({ ok: false, reason: 'free_pool_exhausted', tried: [] });
    expect(sent.models).toEqual([]);
    expect(tally.events).toEqual([]);
    expect(poolHasTargetAfter('groq:third-model')).toBe(false);
    expect(poolHasTargetAfter('groq:first-model')).toBe(true);
  });

  it('treats a model that is no longer in the chain as having nothing after it', async () => {
    expect(poolHasTargetAfter('groq:retired-model')).toBe(false);
    const out = await completeFromPool({ system: 's', prompt: 'p', maxTokens: 10, after: 'groq:retired-model' });
    expect(out.ok).toBe(false);
    expect(sent.models).toEqual([]);
  });

  it('names the model that answered', async () => {
    sent.replies = ['an answer'];
    const out = await completeFromPool({ system: 's', prompt: 'p', maxTokens: 10 });
    expect(out).toMatchObject({ ok: true, target: 'groq:first-model' });
  });
});

describe('askModel: one more pool model when a pool answer fails its check', () => {
  it('asks the next model once and returns its answer when that one passes', async () => {
    sent.replies = ['not json', 'a good answer'];
    const reply = await askModel(SPEC, { fact: 'x' }, { creds: POOL, identity: 'reader-1', retryNextPoolModel: true });
    expect(reply).toMatchObject({ ok: true, value: 'a good answer', via: 'free_pool', model: 'second-model' });
    expect(sent.models).toEqual(['groq:first-model', 'groq:second-model']);
    // One usage row per model asked.
    expect(recordAiRun).toHaveBeenCalledTimes(2);
  });

  it('stops after one retry, and the first refusal stands when the retry also fails', async () => {
    sent.replies = ['not json', 'still not json', 'a good answer'];
    const reply = await askModel(SPEC, { fact: 'x' }, { creds: POOL, identity: 'reader-1', retryNextPoolModel: true });
    expect(reply).toMatchObject({ ok: false, failed: 'check', model: 'first-model' });
    expect(sent.models).toEqual(['groq:first-model', 'groq:second-model']);
  });

  it('does not retry unless the route asked for it', async () => {
    sent.replies = ['not json', 'a good answer'];
    const reply = await askModel(SPEC, { fact: 'x' }, { creds: POOL, identity: 'reader-1' });
    expect(reply).toMatchObject({ ok: false, failed: 'check' });
    expect(sent.models).toEqual(['groq:first-model']);
  });

  it('does not retry when the last model in the chain answered', async () => {
    vi.stubEnv('LYRA_FREE_POOL', 'groq:only-model');
    sent.replies = ['not json', 'a good answer'];
    const reply = await askModel(SPEC, { fact: 'x' }, { creds: POOL, identity: 'reader-1', retryNextPoolModel: true });
    expect(reply).toMatchObject({ ok: false, failed: 'check' });
    expect(sent.models).toEqual(['groq:only-model']);
  });

  it("never retries a reader's own key into the pool", async () => {
    sent.replies = ['not json', 'a good answer'];
    const own = { provider: 'groq' as const, apiKey: 'reader-key', model: 'their-model', source: 'user' as const };
    const reply = await askModel(SPEC, { fact: 'x' }, { creds: own, identity: 'reader-1', retryNextPoolModel: true });
    expect(reply).toMatchObject({ ok: false, failed: 'check', via: 'user' });
    expect(sent.models).toEqual(['groq:their-model']);
  });

  it('carries no house key into the retry, even when the first credentials had the open-first fall-back', async () => {
    vi.stubEnv('LYRA_FREE_POOL', 'groq:first-model,groq:second-model');
    // Both pool answers fail their check, so a house key - if the retry carried one - would be next.
    sent.replies = ['not json', 'still not json', 'a good answer from the house'];
    const house = { provider: 'openai' as const, apiKey: 'sk-house', model: 'house-model', source: 'hosted_openai' as const };
    const reply = await askModel(SPEC, { fact: 'x' }, { creds: { ...POOL, houseFallback: house }, identity: 'reader-1', retryNextPoolModel: true });
    expect(reply).toMatchObject({ ok: false, failed: 'check' });
    expect(sent.models).toEqual(['groq:first-model', 'groq:second-model']);
    expect(sent.models).not.toContain('openai:house-model');
    expect(chargeHostedBudgetShared).not.toHaveBeenCalled();
  });

  it('charges the retry to the caller\'s free share like any pool answer', async () => {
    vi.stubEnv('LYRA_FREE_PER_MINUTE', '1');
    sent.replies = ['not json', 'a good answer'];
    const reply = await askModel(SPEC, { fact: 'x' }, { creds: POOL, identity: 'reader-2', retryNextPoolModel: true });
    // The first answer used the caller's one free answer this minute; the retry is refused for it.
    expect(reply).toMatchObject({ ok: false, failed: 'check' });
    expect(sent.models).toEqual(['groq:first-model']);
  });
});
