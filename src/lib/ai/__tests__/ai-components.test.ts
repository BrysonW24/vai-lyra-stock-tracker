/**
 * The switch for who answers each AI component (src/lib/ai/ai-components.json).
 *
 * Founder, 13 Dec 2026: open models by default for every AI component, with a switch per component to
 * paid or to the reader's own key. These tests run the real file, the real resolver and the real
 * answerWith(), with the free pool configured but unable to answer, and watch which keys reach a
 * provider:
 *   - `open` never reaches a key Lyra pays for, for any reader;
 *   - `paid` reaches it only for a signed-in reader whose plan includes AI (as before the switch);
 *   - `byok` reaches nothing but the reader's own key;
 *   - a reader's own key is honoured in `open` and `byok`, and never swapped for a paid one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const providerCalls = vi.hoisted(() => ({ keys: [] as string[] }));
const forced = vi.hoisted(() => ({ mode: null as null | 'open' | 'paid' | 'byok' }));

vi.mock('@/lib/ai/free-pool', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/ai/free-pool')>();
  return {
    ...real,
    chargeFreeCaps: vi.fn(async () => ({ ok: true })),
    completeFromPool: vi.fn(async () => ({ ok: false, reason: 'free_pool_exhausted', tried: [] })),
  };
});
vi.mock('@/lib/ai/gateway', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/ai/gateway')>();
  return {
    ...real,
    complete: vi.fn(async (req: { provider: string; apiKey: string; model?: string }) => {
      providerCalls.keys.push(req.apiKey);
      return { text: 'answer', provider: req.provider, model: req.model ?? 'm', usage: null, costUsd: null };
    }),
  };
});
// Lets a test put a component in a mode the shipped file does not use, to prove what each mode does.
vi.mock('@/lib/ai/components', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/ai/components')>();
  return { ...real, componentMode: (id: Parameters<typeof real.componentMode>[0]) => forced.mode ?? real.componentMode(id) };
});
vi.mock('@/lib/ai/budget-tracker', () => ({ chargeHostedBudgetShared: vi.fn(async () => ({ decision: 'allow' })) }));
vi.mock('@/lib/ai/pool-tally', () => ({ countPool: vi.fn(async () => {}) }));
vi.mock('@/lib/cache', () => ({ sharedStoreConfigured: () => false, upstashCommand: async () => null }));

import { AI_COMPONENT_IDS, AI_MODES, aiComponent, componentMode, readComponent, type AiComponentId, type AiMode } from '@/lib/ai/components';
import { resolveAiCredentials } from '@/lib/ai/credentials';
import { answerWith } from '@/lib/ai/answer';
import { whoAnswers } from '@/lib/ai/who-answers';
import type { AiProvider } from '@/lib/ai/gateway';

const PROVIDERS: AiProvider[] = ['openai', 'google', 'anthropic', 'openrouter', 'xai'];
const HOUSE_KEYS = ['sk-house-openai', 'g-house-shared'];
const BOOL = [false, true];
const APP = AI_COMPONENT_IDS.filter((id) => aiComponent(id).runs === 'app');

describe('reading the switch file', () => {
  it('reads a mode the component does not allow as open, so a bad edit can never start paying', () => {
    expect(readComponent({ runs: 'app', mode: 'paid', allows: ['open', 'byok'] }).mode).toBe('open');
    expect(readComponent({ runs: 'app', mode: 'Paid', allows: ['open', 'paid'] }).mode).toBe('open');
    expect(readComponent({ runs: 'app', mode: 'premium', allows: ['open', 'paid'] }).mode).toBe('open');
    expect(readComponent(undefined).mode).toBe('open');
  });

  it('keeps a mode the component allows', () => {
    expect(readComponent({ runs: 'app', mode: 'paid', allows: ['open', 'paid'] }).mode).toBe('paid');
    expect(readComponent({ runs: 'app', mode: 'byok', allows: ['open', 'byok'] }).mode).toBe('byok');
  });

  it('always allows open, even when the list leaves it out', () => {
    expect(readComponent({ runs: 'app', mode: 'open', allows: ['paid'] }).allows).toEqual(['open', 'paid']);
    expect(readComponent({ runs: 'app', mode: 'open' }).allows).toEqual(['open']);
  });

  it('never puts a worker on a reader key: a worker has no reader', () => {
    const worker = readComponent({ runs: 'worker', mode: 'byok', allows: ['open', 'paid', 'byok'] });
    expect(worker.mode).toBe('open');
    expect(worker.allows).toEqual(['open', 'paid']);
  });

  it('the shipped file: every component has a mode it allows and says what it is', () => {
    expect(AI_COMPONENT_IDS.length).toBeGreaterThan(0);
    for (const id of AI_COMPONENT_IDS) {
      const entry = aiComponent(id);
      expect(entry.allows, id).toContain(entry.mode);
      expect(entry.allows.every((mode) => (AI_MODES as readonly string[]).includes(mode)), id).toBe(true);
      expect(entry.what.length, id).toBeGreaterThan(0);
    }
  });

  it('names the three worker components the worker lane reads', () => {
    for (const id of ['daily_read', 'evening_briefing', 'content_review'] as AiComponentId[]) {
      expect(aiComponent(id)?.runs, id).toBe('worker');
    }
  });
});

describe('who pays, per mode, when the free pool cannot answer', () => {
  beforeEach(() => {
    vi.stubEnv('OPENAI_API_KEY', HOUSE_KEYS[0]);
    vi.stubEnv('GOOGLE_AI_KEY', HOUSE_KEYS[1]);
    vi.stubEnv('GROQ_API_KEY', 'groq-free');
    vi.stubEnv('CLOUDFLARE_AI_TOKEN', '');
    vi.stubEnv('OPENROUTER_API_KEY', '');
    vi.stubEnv('VERCEL', '');
    providerCalls.keys = [];
    forced.mode = null;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    forced.mode = null;
  });

  /** Every reader, provider and open-first setting, for one component in one mode; how many reached a paid key. */
  async function run(component: AiComponentId, mode: AiMode, ownKey = '') {
    forced.mode = mode;
    let paid = 0;
    let cases = 0;
    for (const openFirst of BOOL) for (const authenticated of BOOL) for (const aiIncluded of BOOL) for (const provider of PROVIDERS) {
      vi.stubEnv('LYRA_OPEN_FIRST', openFirst ? '1' : '0');
      providerCalls.keys = [];
      const creds = resolveAiCredentials({ provider, apiKey: ownKey }, { authenticated, aiIncluded, allowFreePool: true, component });
      await answerWith(creds, 'reader', { system: 's', prompt: 'p', maxTokens: 10, budgetTokens: 10 });
      const where = JSON.stringify({ component, mode, openFirst, authenticated, aiIncluded, provider, source: creds.source });
      const reachedHouse = providerCalls.keys.some((key) => HOUSE_KEYS.includes(key));
      if (reachedHouse) {
        paid += 1;
        expect(mode, where).toBe('paid');
        expect(authenticated && aiIncluded, where).toBe(true);
      }
      if (ownKey) expect(providerCalls.keys, where).toEqual([ownKey]);
      if (mode === 'byok' && !ownKey) {
        expect(creds.source, where).toBe('none');
        expect(providerCalls.keys, where).toEqual([]);
      }
      if (mode === 'open' && !ownKey) expect(['free_pool', 'none'], where).toContain(creds.source);
      cases += 1;
    }
    expect(cases).toBe(40);
    return paid;
  }

  for (const id of APP) {
    it(`${id}: open never reaches a paid key, for any reader`, async () => {
      expect(await run(id, 'open')).toBe(0);
    });

    it(`${id}: byok reaches no key at all without the reader's own`, async () => {
      expect(await run(id, 'byok')).toBe(0);
    });

    it(`${id}: the reader's own key answers in open and byok, never swapped for a paid one`, async () => {
      expect(await run(id, 'open', 'reader-own-key')).toBe(0);
      expect(await run(id, 'byok', 'reader-own-key')).toBe(0);
    });
  }

  it('paid reaches the house key for an entitled reader, and only them (not a vacuous pass)', async () => {
    expect(await run('chat', 'paid')).toBeGreaterThan(0);
  });

  it('the shipped file puts a component in the mode the resolver acts on', async () => {
    // No forcing: what the file says is what the resolver does.
    forced.mode = null;
    vi.stubEnv('LYRA_OPEN_FIRST', '0');
    const creds = resolveAiCredentials({ provider: 'openai', apiKey: '' }, { authenticated: true, aiIncluded: true, allowFreePool: true, component: 'chat' });
    if (componentMode('chat') === 'paid') expect(creds.source).toBe('hosted_openai');
    else expect(creds.source).not.toBe('hosted_openai');
  });
});

describe('the chat sheet says who answers, from the openFirst the status reports', () => {
  // /api/ai/status reports openFirst as LYRA_OPEN_FIRST || chat's mode is not `paid`. Known gap: a chat
  // in `byok` mode still reads as the free pool on the sheet; nothing ships in byok today.
  const entitled = { authenticated: true, aiIncluded: true, hostedOpenAi: true, freeAvailable: true } as const;

  it('agrees with the resolver in open and paid for an entitled reader with LYRA_OPEN_FIRST=0', () => {
    vi.stubEnv('OPENAI_API_KEY', HOUSE_KEYS[0]);
    vi.stubEnv('GROQ_API_KEY', 'groq-free');
    vi.stubEnv('LYRA_OPEN_FIRST', '0');
    const expected = { free_pool: 'free', hosted_openai: 'hosted', none: 'none' } as Record<string, string>;
    for (const mode of ['open', 'paid'] as const) {
      forced.mode = mode;
      const creds = resolveAiCredentials({ provider: 'openai', apiKey: '' }, { authenticated: true, aiIncluded: true, allowFreePool: true, component: 'chat' });
      expect(whoAnswers({ ...entitled, openFirst: mode !== 'paid' }, 'openai'), mode).toBe(expected[creds.source]);
    }
    expect(expected[resolveAiCredentials({ provider: 'openai', apiKey: '' }, { authenticated: true, aiIncluded: true, allowFreePool: true, component: 'chat' }).source]).toBe('hosted');
    forced.mode = null;
    vi.unstubAllEnvs();
  });
});
