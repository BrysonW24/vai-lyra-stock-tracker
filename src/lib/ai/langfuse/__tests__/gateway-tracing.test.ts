/**
 * Tracing wired into the app's real model calls: the gateway's complete() and the one door,
 * askModel(). Run against a stubbed network that answers as the provider and as Langfuse.
 *
 * What must hold: tracing is an optimisation. With no Langfuse keys, or with Langfuse failing, a
 * model call returns and throws exactly what it did before. With keys, each provider asked is one
 * generation, labelled by the feature that asked, and nothing a reader or the prompt said leaves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const answerMock = vi.fn();
vi.mock('@/lib/ai/answer', () => ({ answerWith: (...a: unknown[]) => answerMock(...a) }));
vi.mock('@/lib/ai/audit', () => ({ recordAiRun: async () => undefined, hashInput: () => 'h' }));

import { complete, resetProviderBreakersForTests } from '@/lib/ai/gateway';
import { flushLangfuse, withTraceLabels } from '@/lib/ai/langfuse';
import { askModel, type PromptSpec } from '@/lib/ai/model';

const PROMPT = 'My email is jo@example.com and I hold 400 NVDA';
const PARAMS = { provider: 'openai' as const, apiKey: 'sk-test-not-real', system: 'You are Lyra', prompt: PROMPT, maxAttempts: 1 };
const PROVIDER_OK = () => new Response(JSON.stringify({ output_text: 'NVDA closed in the reset band.', usage: { input_tokens: 12, output_tokens: 5 } }), { status: 200 });

interface Call {
  url: string;
  body: string;
}

type LangfuseMode = 'ok' | 'down' | 'http500';

function stubNetwork(provider: () => Response | Promise<Response>, langfuse: LangfuseMode = 'ok'): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), body: String(init?.body ?? '') });
      if (!String(url).startsWith('https://jp.cloud.langfuse.com')) return provider();
      if (langfuse === 'down') throw new Error('getaddrinfo ENOTFOUND jp.cloud.langfuse.com');
      if (langfuse === 'http500') return new Response('boom', { status: 500 });
      return new Response('{}', { status: 200 });
    }),
  );
  return calls;
}

function setEnv(keys: boolean): void {
  // Pinned whatever the runner says: CI runs on pull_request events, which keep tracing off.
  vi.stubEnv('GITHUB_EVENT_NAME', '');
  vi.stubEnv('LANGFUSE_TRACING', '');
  vi.stubEnv('LANGFUSE_HOST', '');
  vi.stubEnv('LANGFUSE_RUN_UNIT_CAP', '');
  vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
  vi.stubEnv('KV_REST_API_URL', '');
  vi.stubEnv('KV_REST_API_TOKEN', '');
  vi.stubEnv('LANGFUSE_BASE_URL', keys ? 'https://jp.cloud.langfuse.com' : '');
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', keys ? 'pk-lf-test' : '');
  vi.stubEnv('LANGFUSE_SECRET_KEY', keys ? 'sk-lf-test' : '');
}

const langfuseCalls = (calls: Call[]) => calls.filter((c) => c.url.startsWith('https://jp.cloud.langfuse.com'));
const providerCalls = (calls: Call[]) => calls.filter((c) => !c.url.startsWith('https://jp.cloud.langfuse.com'));

type Attr = { key: string; value: { stringValue?: string; arrayValue?: { values: { stringValue: string }[] } } };
function spanAttrs(call: Call): Record<string, string | string[]> {
  const body = JSON.parse(call.body) as { resourceSpans: { scopeSpans: { spans: { traceId: string; attributes: Attr[] }[] }[] }[] };
  const span = body.resourceSpans[0].scopeSpans[0].spans[0];
  return Object.fromEntries(
    span.attributes.map((a) => [a.key, a.value.arrayValue ? a.value.arrayValue.values.map((v) => v.stringValue) : (a.value.stringValue ?? '')]),
  );
}
const traceIdOf = (call: Call) =>
  (JSON.parse(call.body) as { resourceSpans: { scopeSpans: { spans: { traceId: string }[] }[] }[] }).resourceSpans[0].scopeSpans[0].spans[0].traceId;

beforeEach(() => {
  resetProviderBreakersForTests();
  answerMock.mockReset();
});
afterEach(async () => {
  await flushLangfuse();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetProviderBreakersForTests();
});

describe('the gateway with no Langfuse keys', () => {
  it('returns the answer as before and calls only the provider', async () => {
    setEnv(false);
    const calls = stubNetwork(PROVIDER_OK);
    const result = await complete(PARAMS);
    await flushLangfuse();
    expect(result).toMatchObject({ text: 'NVDA closed in the reset band.', provider: 'openai', usage: { inputTokens: 12, outputTokens: 5 } });
    expect(calls.map((c) => c.url)).toEqual(['https://api.openai.com/v1/responses']);
  });

  it('throws the provider failure as before, and still calls nobody else', async () => {
    setEnv(false);
    const calls = stubNetwork(() => new Response('nope', { status: 401 }));
    await expect(complete(PARAMS)).rejects.toThrow('openai 401: authentication failed');
    await flushLangfuse();
    expect(langfuseCalls(calls)).toHaveLength(0);
  });
});

describe('the gateway with Langfuse keys', () => {
  it('sends one generation labelled by the caller, with tokens and latency, and no prompt or answer text', async () => {
    setEnv(true);
    const calls = stubNetwork(PROVIDER_OK);
    const result = await withTraceLabels({ component: 'circle_chat' }, () => complete(PARAMS));
    await flushLangfuse();
    expect(result.text).toBe('NVDA closed in the reset band.');
    const sent = langfuseCalls(calls);
    expect(sent.map((c) => c.url)).toEqual(['https://jp.cloud.langfuse.com/api/public/otel/v1/traces']);
    const attrs = spanAttrs(sent[0]);
    expect(attrs).toMatchObject({
      'langfuse.trace.name': 'circle_chat.answer',
      'langfuse.observation.metadata.component': 'circle_chat',
      'langfuse.observation.metadata.provider': 'openai',
      'langfuse.observation.metadata.outcome': 'ok',
      'langfuse.observation.usage_details': '{"input":12,"output":5}',
      'langfuse.observation.level': 'DEFAULT',
    });
    expect(attrs['langfuse.trace.tags']).toContain('lane:shared');
    expect(Number(attrs['langfuse.observation.metadata.latency_ms'])).toBeGreaterThanOrEqual(0);
    for (const text of ['jo@example.com', 'NVDA', 'You are Lyra', 'reset band']) expect(sent[0].body).not.toContain(text);
  });

  it('names an unlabelled call app.answer, so no call goes untraced', async () => {
    setEnv(true);
    const calls = stubNetwork(PROVIDER_OK);
    await complete(PARAMS);
    await flushLangfuse();
    expect(spanAttrs(langfuseCalls(calls)[0])['langfuse.trace.name']).toBe('app.answer');
  });

  it('throws a provider failure exactly as before, and traces it as an error with a reason code only', async () => {
    setEnv(true);
    const calls = stubNetwork(() => new Response('{"error":"bad key for jo@example.com"}', { status: 401 }));
    await expect(complete(PARAMS)).rejects.toThrow('openai 401: authentication failed');
    await flushLangfuse();
    const sent = langfuseCalls(calls);
    expect(sent).toHaveLength(1);
    expect(spanAttrs(sent[0])).toMatchObject({
      'langfuse.observation.metadata.outcome': 'error',
      'langfuse.observation.level': 'ERROR',
      'langfuse.observation.status_message': 'invalid_key',
    });
    expect(sent[0].body).not.toContain('jo@example.com');
  });

  for (const mode of ['down', 'http500'] as const) {
    it(`returns the answer unchanged when Langfuse is ${mode}`, async () => {
      setEnv(true);
      const calls = stubNetwork(PROVIDER_OK, mode);
      const result = await complete(PARAMS);
      await expect(flushLangfuse()).resolves.toBeUndefined();
      expect(result.text).toBe('NVDA closed in the reset band.');
      expect(providerCalls(calls)).toHaveLength(1);
    });
  }
});

describe('askModel, the one door', () => {
  const SPEC: PromptSpec<{ fact: string }, string> = {
    feature: 'explain_signal',
    promptVersion: 'explain-v9',
    words: { fact: 'engine' },
    maxTokens: 10,
    budgetTokens: 20,
    render: ({ fact }) => ({ system: 'sys', prompt: fact }),
    check: (text) => (/\bbuy\b/i.test(text) ? { status: 'refused', reason: 'guardrail_block', audited: text } : { status: 'ok', value: text, audited: text }),
  };
  const asker = { creds: { provider: 'openai' as const, apiKey: 'sk-test-not-real', source: 'user' as const }, identity: 'reader-1' };

  it('labels every provider it asks with its feature and prompt version, then scores guard_pass on the same trace', async () => {
    setEnv(true);
    const calls = stubNetwork(PROVIDER_OK);
    // The real gateway answers inside the mocked answerWith, so the labels must reach it unaided.
    answerMock.mockImplementation(async () => {
      const r = await complete(PARAMS);
      return { ok: true, text: 'Buy it now.', provider: r.provider, model: r.model, usage: r.usage, costUsd: r.costUsd, via: 'user' };
    });
    const reply = await askModel(SPEC, { fact: 'RSI 41' }, asker);
    await flushLangfuse();
    expect(reply).toMatchObject({ ok: false, failed: 'check' });
    const [span, scores] = langfuseCalls(calls);
    expect(spanAttrs(span)).toMatchObject({
      'langfuse.trace.name': 'explain_signal.answer',
      'langfuse.observation.metadata.component': 'explain_signal',
      'langfuse.version': 'explain-v9',
    });
    expect(scores.url).toBe('https://jp.cloud.langfuse.com/api/public/ingestion');
    const [event] = (JSON.parse(scores.body) as { batch: { body: { traceId: string; name: string; value: number; dataType: string } }[] }).batch;
    expect(event.body).toMatchObject({ traceId: traceIdOf(span), name: 'guard_pass', value: 0, dataType: 'BOOLEAN' });
    expect(scores.body).not.toContain('Buy it now');
  });

  it('gives the same reply with Langfuse down as with no keys at all', async () => {
    answerMock.mockResolvedValue({ ok: true, text: 'Breadth was narrow.', provider: 'openai', model: 'm', usage: null, costUsd: null, via: 'user' });
    setEnv(false);
    stubNetwork(PROVIDER_OK);
    const without = await askModel(SPEC, { fact: 'RSI 41' }, asker);
    vi.unstubAllEnvs();
    setEnv(true);
    stubNetwork(PROVIDER_OK, 'down');
    const withDown = await askModel(SPEC, { fact: 'RSI 41' }, asker);
    await flushLangfuse();
    expect(withDown).toEqual(without);
    expect(without).toMatchObject({ ok: true, value: 'Breadth was narrow.' });
  });
});
