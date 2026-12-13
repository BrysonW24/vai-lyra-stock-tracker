import { describe, it, expect, afterEach, vi } from 'vitest';
import { resolveAiCredentials } from '@/lib/ai/credentials';

/**
 * Guards the core financial-DoS fix AND the per-user entitlement: the hosted/shared SERVER key must
 * never be reachable by an unauthenticated caller, and now also never by an authenticated caller who
 * is not AI-included (the guard includes every signed-in account, so in the app that is no one). A user's own BYOK key is always
 * honoured, and when a server key IS used the model is server-pinned.
 */
describe('resolveAiCredentials auth + entitlement gating', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('honours a browser BYOK key regardless of auth or entitlement, keeping the user-chosen model', () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-hosted');
    const creds = resolveAiCredentials(
      { provider: 'openai', apiKey: 'sk-user-own', model: 'gpt-5.5' },
      { authenticated: false, aiIncluded: false },
    );
    expect(creds.source).toBe('user');
    expect(creds.apiKey).toBe('sk-user-own');
    expect(creds.model).toBe('gpt-5.5');
  });

  it('NEVER hands an anonymous caller the hosted server key (even if flagged included)', () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-hosted');
    vi.stubEnv('GOOGLE_AI_KEY', 'g-shared');
    expect(resolveAiCredentials({ provider: 'openai' }, { authenticated: false, aiIncluded: true }).source).toBe('none');
    expect(resolveAiCredentials({ provider: 'google' }, { authenticated: false, aiIncluded: true }).source).toBe('none');
  });

  it('NEVER hands the hosted key to a caller who is not AI-included', () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-hosted');
    vi.stubEnv('GOOGLE_AI_KEY', 'g-shared');
    const openai = resolveAiCredentials({ provider: 'openai' }, { authenticated: true, aiIncluded: false });
    expect(openai.source).toBe('none');
    expect(openai.apiKey).toBe('');
    expect(resolveAiCredentials({ provider: 'google' }, { authenticated: true, aiIncluded: false }).source).toBe('none');
  });

  it('gives an authenticated + included caller the hosted key but PINS the model', () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-hosted');
    vi.stubEnv('LYRA_HOSTED_OPENAI_MODEL', 'gpt-5-mini');
    const creds = resolveAiCredentials(
      { provider: 'openai', model: 'gpt-5.5-the-expensive-one' },
      { authenticated: true, aiIncluded: true },
    );
    expect(creds.source).toBe('hosted_openai');
    expect(creds.apiKey).toBe('sk-hosted');
    expect(creds.model).toBe('gpt-5-mini'); // client's model choice was ignored on our key
  });

  it('gives an authenticated + included caller the shared Google key, model server-pinned', () => {
    vi.stubEnv('GOOGLE_AI_KEY', 'g-shared');
    const creds = resolveAiCredentials(
      { provider: 'google', model: 'gemini-ultra' },
      { authenticated: true, aiIncluded: true },
    );
    expect(creds.source).toBe('shared_google');
    expect(creds.apiKey).toBe('g-shared');
    expect(creds.model).toBeUndefined(); // no LYRA_SHARED_GOOGLE_MODEL set -> gateway default
  });

  it('resolves to none when authenticated + included but no server key is configured', () => {
    vi.stubEnv('OPENAI_API_KEY', '');
    const creds = resolveAiCredentials({ provider: 'openai' }, { authenticated: true, aiIncluded: true });
    expect(creds.source).toBe('none');
    expect(creds.apiKey).toBe('');
  });
});

/**
 * Everything in `ai` arrives from a request body. Before 2026-10 the provider and model strings
 * were trusted as typed: an anonymous caller could send any non-empty "key" plus ~31 KB of text as
 * the model name, trip the injection screen, and have the server store that text in the audit
 * table through the service role - 30 times a minute per address.
 */
describe('resolveAiCredentials treats the request body as untrusted', () => {
  afterEach(() => vi.unstubAllEnvs());
  const anonymous = { authenticated: false, aiIncluded: false };

  it('drops a model string that is not shaped like a model id', () => {
    const huge = 'x'.repeat(31_000);
    for (const model of [huge, 'gpt 5 <script>', '../../etc/passwd\n', '', '   ']) {
      const creds = resolveAiCredentials({ provider: 'openai', apiKey: 'sk-user', model }, anonymous);
      expect(creds.model).toBeUndefined();
    }
  });

  it('keeps every real model-id shape the providers use', () => {
    for (const model of ['gpt-5.5', 'claude-fable-5-1', 'anthropic/claude-3.5-sonnet:beta', 'models/gemini-2.5-pro', 'ft:gpt-4o-mini-2024-07-18:org::abc123', 'x-ai/grok-4']) {
      expect(resolveAiCredentials({ provider: 'openrouter', apiKey: 'sk-user', model }, anonymous).model).toBe(model);
    }
  });

  it('never lets a client-chosen string become the provider', () => {
    const forged = { provider: 'x'.repeat(5_000), apiKey: 'sk-user' } as unknown as Parameters<typeof resolveAiCredentials>[0];
    expect(resolveAiCredentials(forged, anonymous).provider).toBe('openai');
    expect(resolveAiCredentials(forged, anonymous, 'anthropic').provider).toBe('anthropic');
  });

  it('survives non-string fields instead of throwing', () => {
    const junk = { provider: 42, apiKey: { nested: true }, model: ['a'] } as unknown as Parameters<typeof resolveAiCredentials>[0];
    expect(resolveAiCredentials(junk, anonymous)).toEqual({ provider: 'openai', apiKey: '', model: undefined, source: 'none' });
  });

  it('does not treat an absurdly long string as a key', () => {
    expect(resolveAiCredentials({ provider: 'openai', apiKey: 'k'.repeat(5_000) }, anonymous).source).toBe('none');
  });
});

/**
 * The free pool (v0.140.0): open models on free hosted tiers, for anyone - but only on a route
 * that opted in, never ahead of the caller's own key, and never as a way to reach a paid key.
 */
describe('resolveAiCredentials and the free pool', () => {
  afterEach(() => vi.unstubAllEnvs());

  const withPool = () => {
    vi.stubEnv('GROQ_API_KEY', 'groq-free');
    vi.stubEnv('OPENAI_API_KEY', 'sk-hosted');
  };

  it('gives an anonymous caller the pool on a route that allows it - with no key in hand', () => {
    withPool();
    const creds = resolveAiCredentials({ provider: 'openai' }, { authenticated: false, aiIncluded: false, allowFreePool: true });
    expect(creds).toEqual({ provider: 'groq', apiKey: '', model: undefined, source: 'free_pool' });
  });

  it('never hands out the pool on a route that did not opt in', () => {
    withPool();
    expect(resolveAiCredentials({ provider: 'openai' }, { authenticated: false, aiIncluded: false }).source).toBe('none');
    expect(resolveAiCredentials({ provider: 'openai' }, { authenticated: true, aiIncluded: true }).source).toBe('hosted_openai');
  });

  it('an entitled reader is answered by the open pool first, with the house key as the stated fall-back (open-first, row 531)', () => {
    withPool();
    const creds = resolveAiCredentials({ provider: 'openai' }, { authenticated: true, aiIncluded: true, allowFreePool: true });
    expect(creds).toMatchObject({ source: 'free_pool', houseFallback: { source: 'hosted_openai', apiKey: 'sk-hosted' } });
    // On a route that did not opt in the house key answers, with nothing behind it.
    expect(resolveAiCredentials({ provider: 'openai' }, { authenticated: true, aiIncluded: true }).poolFallback).toBe(false);
  });

  it('with LYRA_OPEN_FIRST=0 the house key answers first with the pool behind it, as before', () => {
    withPool();
    vi.stubEnv('LYRA_OPEN_FIRST', '0');
    const creds = resolveAiCredentials({ provider: 'openai' }, { authenticated: true, aiIncluded: true, allowFreePool: true });
    expect(creds).toMatchObject({ source: 'hosted_openai', apiKey: 'sk-hosted', poolFallback: true });
  });

  it('gives the pool to a reader who is not AI-included, and to an entitled one on a provider the house holds no key for', () => {
    withPool();
    expect(resolveAiCredentials({ provider: 'openai' }, { authenticated: true, aiIncluded: false, allowFreePool: true }).source).toBe('free_pool');
    // The house has an OpenAI key only: an entitled reader who picked Anthropic gets the pool, not nothing.
    expect(resolveAiCredentials({ provider: 'anthropic' }, { authenticated: true, aiIncluded: true, allowFreePool: true }).source).toBe('free_pool');
  });

  it("still honours the caller's own key first, with their model", () => {
    withPool();
    const creds = resolveAiCredentials({ provider: 'anthropic', apiKey: 'sk-mine', model: 'claude-x' }, { authenticated: false, aiIncluded: false, allowFreePool: true });
    expect(creds).toMatchObject({ source: 'user', provider: 'anthropic', apiKey: 'sk-mine', model: 'claude-x' });
  });

  it('does not let a request choose a pool provider or a pool model', () => {
    withPool();
    // groq / cloudflare are not user-selectable providers: a client string naming one is ignored.
    const named = resolveAiCredentials({ provider: 'groq' as never, apiKey: 'k', model: 'x' }, { authenticated: false, aiIncluded: false, allowFreePool: true });
    expect(named.provider).toBe('openai');
    const pooled = resolveAiCredentials({ provider: 'openai', model: 'evil/expensive-model' }, { authenticated: false, aiIncluded: false, allowFreePool: true });
    expect(pooled.model).toBeUndefined();
  });

  it('falls back to the old rules when no pool key is configured', () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-hosted');
    expect(resolveAiCredentials({ provider: 'openai' }, { authenticated: false, aiIncluded: false, allowFreePool: true }).source).toBe('none');
    expect(resolveAiCredentials({ provider: 'openai' }, { authenticated: true, aiIncluded: true, allowFreePool: true }).source).toBe('hosted_openai');
  });
});
