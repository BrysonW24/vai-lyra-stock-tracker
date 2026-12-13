/**
 * What the app's Langfuse tracer does, run for real against a fake network and an in-memory Redis:
 * inert without keys, never throws, the 40k/48k budget, the reader opt-out, metadata only (no
 * prompt or answer ever leaves), the PII scrub and both host variable names. No test here reaches
 * Langfuse.
 */
import { describe, expect, it } from 'vitest';
import { MemoryUnitStore, dayKey, monthKey, sydneyDay, type UnitStore } from '../budget';
import { createLangfuseTracer, type GenerationTrace } from '../index';
import type { Env, FetchLike } from '../transport';

const NOW = new Date('2026-12-13T09:30:00Z'); // 8:30pm Sunday in Sydney
const KEYS: Env = {
  LANGFUSE_BASE_URL: 'https://jp.cloud.langfuse.com',
  LANGFUSE_PUBLIC_KEY: 'pk-lf-test-public',
  LANGFUSE_SECRET_KEY: 'sk-lf-test-secret',
};

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function fakeNetwork(mode: 'ok' | 'reject' | 'hang' | 'http500' | 'partial' = 'ok') {
  const sent: Sent[] = [];
  const fetchImpl: FetchLike = (url, init) => {
    sent.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    if (mode === 'reject') return Promise.reject(new Error('getaddrinfo ENOTFOUND'));
    if (mode === 'hang') {
      return new Promise((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    if (mode === 'http500') return Promise.resolve(new Response('boom', { status: 500 }));
    if (mode === 'partial') return Promise.resolve(new Response(JSON.stringify({ successes: [], errors: [{ id: 'x', status: 400 }] }), { status: 207 }));
    return Promise.resolve(new Response(url.endsWith('/ingestion') ? JSON.stringify({ successes: [{ id: 'x', status: 201 }], errors: [] }) : '{}', { status: 200 }));
  };
  return { sent, fetchImpl };
}

function setup(options: { env?: Env; network?: ReturnType<typeof fakeNetwork>; store?: UnitStore; timeoutMs?: number } = {}) {
  const network = options.network ?? fakeNetwork();
  const store = options.store ?? new MemoryUnitStore();
  const tracer = createLangfuseTracer({
    env: () => options.env ?? KEYS,
    fetchImpl: network.fetchImpl,
    store: () => store,
    schedule: () => undefined,
    now: () => NOW,
    timeoutMs: options.timeoutMs ?? 2_500,
    release: '0.249.0',
  });
  return { tracer, sent: network.sent, store };
}

const call = (over: Partial<GenerationTrace> = {}): GenerationTrace => ({
  name: 'chat.answer',
  component: 'chat',
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  latencyMs: 1200,
  inputTokens: 800,
  outputTokens: 200,
  outcome: 'ok',
  ...over,
});

const spanOf = (s: Sent) => {
  const spans = (s.body.resourceSpans as { scopeSpans: { spans: Record<string, unknown>[] }[] }[])[0].scopeSpans[0].spans;
  return spans[0] as { traceId: string; spanId: string; name: string; startTimeUnixNano: string; endTimeUnixNano: string; attributes: { key: string; value: { stringValue?: string } }[] };
};
const attrsOf = (s: Sent) => Object.fromEntries(spanOf(s).attributes.map((a) => [a.key, a.value.stringValue ?? a.value]));
const day = (store: UnitStore, field: string) => store.hmget(dayKey(sydneyDay(NOW)), [field]).then(([n]) => n);

describe('inert without configuration', () => {
  it('sends nothing and touches no store when the keys are missing, and still returns a trace id', async () => {
    const touched: string[] = [];
    const spy: UnitStore = {
      incrBy: async (k) => {
        touched.push(k);
        return 0;
      },
      hincrBy: async (k) => {
        touched.push(k);
      },
      expire: async () => undefined,
      get: async () => 0,
      hmget: async (_k, f) => f.map(() => 0),
    };
    const { tracer, sent } = setup({ env: { LANGFUSE_BASE_URL: 'https://jp.cloud.langfuse.com' }, store: spy });
    const id = tracer.traceGeneration(call());
    tracer.scoreTrace(id, { accuracy: 1 });
    await tracer.flush();
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(sent).toHaveLength(0);
    expect(touched).toHaveLength(0);
    expect(tracer.status()).toEqual({ connected: false, reason: 'missing_keys', host: null });
  });

  it('stays off on a pull request run, when switched off, and for a plain-http host', async () => {
    for (const [env, reason] of [
      [{ ...KEYS, GITHUB_EVENT_NAME: 'pull_request' }, 'pull_request'],
      [{ ...KEYS, LANGFUSE_TRACING: 'off' }, 'switched_off'],
      [{ ...KEYS, LANGFUSE_BASE_URL: 'http://langfuse.example.com' }, 'insecure_url'],
    ] as const) {
      const { tracer, sent } = setup({ env });
      tracer.traceGeneration(call());
      await tracer.flush();
      expect(sent).toHaveLength(0);
      expect(tracer.status().reason).toBe(reason);
    }
  });
});

describe('both host variable names', () => {
  it('reads LANGFUSE_BASE_URL', async () => {
    const { tracer, sent } = setup();
    tracer.traceGeneration(call());
    await tracer.flush();
    expect(sent.map((s) => s.url)).toEqual(['https://jp.cloud.langfuse.com/api/public/otel/v1/traces']);
  });

  it('reads LANGFUSE_HOST when LANGFUSE_BASE_URL is not set', async () => {
    const { tracer, sent } = setup({
      env: { LANGFUSE_HOST: 'https://us.cloud.langfuse.com/', LANGFUSE_PUBLIC_KEY: 'pk', LANGFUSE_SECRET_KEY: 'sk' },
    });
    tracer.traceGeneration(call());
    await tracer.flush();
    expect(sent[0].url).toBe('https://us.cloud.langfuse.com/api/public/otel/v1/traces');
  });

  it('prefers LANGFUSE_BASE_URL when both are set', async () => {
    const { tracer, sent } = setup({ env: { ...KEYS, LANGFUSE_HOST: 'https://cloud.langfuse.com' } });
    tracer.traceGeneration(call());
    await tracer.flush();
    expect(sent[0].url.startsWith('https://jp.cloud.langfuse.com/')).toBe(true);
  });
});

describe('what a traced call sends', () => {
  it('posts one generation span with Basic auth and the v4 header, and its scores to the ingestion batch', async () => {
    const { tracer, sent, store } = setup();
    const runId = '3f2b9c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
    const id = tracer.traceGeneration(call({ traceId: runId, scores: { guard_pass: true } }));
    await tracer.flush();

    expect(id).toBe('3f2b9c1e4d5a4b6c8d7e9f0a1b2c3d4e');
    expect(sent).toHaveLength(2);
    const [otlp, scores] = sent;
    expect(otlp.headers.Authorization).toBe(`Basic ${btoa('pk-lf-test-public:sk-lf-test-secret')}`);
    expect(otlp.headers['x-langfuse-ingestion-version']).toBe('4');
    const span = spanOf(otlp);
    expect(span.traceId).toBe(id);
    expect(span.name).toBe('chat.answer');
    expect(BigInt(span.endTimeUnixNano) - BigInt(span.startTimeUnixNano)).toBe(1_200_000_000n);
    expect(attrsOf(otlp)['langfuse.observation.type']).toBe('generation');
    expect(attrsOf(otlp)['langfuse.release']).toBe('0.249.0');

    expect(scores.url).toBe('https://jp.cloud.langfuse.com/api/public/ingestion');
    const batch = scores.body.batch as { type: string; body: Record<string, unknown> }[];
    expect(batch).toHaveLength(1);
    expect(batch[0].type).toBe('score-create');
    expect(batch[0].body).toMatchObject({ traceId: id, observationId: span.spanId, name: 'guard_pass', value: 1, dataType: 'BOOLEAN' });

    expect(await store.get(monthKey(NOW))).toBe(3);
    expect(await day(store, 'units')).toBe(3);
    expect(await day(store, 'generations')).toBe(1);
  });

  it('sends a later judge score on its own, against the same trace', async () => {
    const { tracer, sent, store } = setup();
    tracer.scoreTrace('3f2b9c1e4d5a4b6c8d7e9f0a1b2c3d4e', { accuracy: 0.9, faithfulness: 1, zest: 0.7, guard_pass: true }, { comment: 'mailed jo@example.com' });
    await tracer.flush();
    expect(sent).toHaveLength(1);
    const batch = sent[0].body.batch as { body: Record<string, unknown> }[];
    expect(batch.map((e) => e.body.name)).toEqual(['accuracy', 'faithfulness', 'zest', 'guard_pass']);
    expect(batch.every((e) => e.body.comment === 'mailed [email]')).toBe(true);
    expect(await store.get(monthKey(NOW))).toBe(4);
  });
});

describe('never throws', () => {
  for (const mode of ['reject', 'http500', 'partial'] as const) {
    it(`returns normally and counts a failed send when the network answers ${mode}`, async () => {
      const network = fakeNetwork(mode);
      const { tracer, store } = setup({ network });
      expect(() => tracer.traceGeneration(call({ scores: { guard_pass: true } }))).not.toThrow();
      await expect(tracer.flush()).resolves.toBeUndefined();
      expect(await day(store, 'send_failed')).toBe(1);
    });
  }

  it('gives up on a send that hangs past its deadline', async () => {
    const network = fakeNetwork('hang');
    const { tracer, store } = setup({ network, timeoutMs: 20 });
    tracer.traceGeneration(call());
    const started = Date.now();
    await tracer.flush();
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(await day(store, 'send_failed')).toBe(1);
  });

  it('carries on with its own count when Redis fails', async () => {
    const broken: UnitStore = {
      incrBy: async () => {
        throw new Error('upstash 503');
      },
      hincrBy: async () => {
        throw new Error('upstash 503');
      },
      expire: async () => {
        throw new Error('upstash 503');
      },
      get: async () => {
        throw new Error('upstash 503');
      },
      hmget: async () => {
        throw new Error('upstash 503');
      },
    };
    const { tracer, sent } = setup({ store: broken });
    tracer.traceGeneration(call());
    await tracer.flush();
    expect(sent).toHaveLength(1);
    await expect(tracer.usage(3)).resolves.toMatchObject({ unitsThisMonth: 0 });
  });

  it('survives garbage input and a scheduler that throws', async () => {
    const network = fakeNetwork();
    const tracer = createLangfuseTracer({
      env: () => KEYS,
      fetchImpl: network.fetchImpl,
      store: () => new MemoryUnitStore(),
      schedule: () => {
        throw new Error('after() outside a request');
      },
      now: () => NOW,
    });
    expect(tracer.traceGeneration(null as unknown as GenerationTrace)).toMatch(/^[0-9a-f]{32}$/);
    expect(() => tracer.scoreTrace(undefined as unknown as string, { accuracy: 1 })).not.toThrow();
    tracer.traceGeneration(call());
    await tracer.flush();
    expect(network.sent).toHaveLength(1);
  });
});

describe('the monthly unit budget', () => {
  const preset = async (used: number) => {
    const store = new MemoryUnitStore();
    await store.incrBy(monthKey(NOW), used);
    return store;
  };

  it('sends everything below 40,000 units', async () => {
    const store = await preset(39_998);
    const { tracer, sent } = setup({ store });
    tracer.traceGeneration(call());
    await tracer.flush();
    expect(sent).toHaveLength(1);
    expect(await store.get(monthKey(NOW))).toBe(40_000);
  });

  it('from 40,000 sends failures only, and gives back the units it refused', async () => {
    const store = await preset(40_000);
    const { tracer, sent } = setup({ store });
    tracer.traceGeneration(call({ outcome: 'ok' }));
    tracer.traceGeneration(call({ outcome: 'ok', scores: { guard_pass: false } }));
    tracer.traceGeneration(call({ outcome: 'fallback', reason: 'rate_limit' }));
    tracer.scoreTrace('run-1', { zest: 0.9 });
    tracer.scoreTrace('run-2', { accuracy: 0.1 });
    await tracer.flush();
    const names = sent.map((s) => (s.url.endsWith('/traces') ? attrsOf(s)['langfuse.trace.metadata.outcome'] : 'score'));
    expect(names.sort()).toEqual(['fallback', 'ok', 'score', 'score']);
    expect(await store.get(monthKey(NOW))).toBe(40_000 + 3 + 2 + 1);
    expect(await day(store, 'dropped_budget')).toBe(2);
  });

  it('stops sending at 48,000, failures included', async () => {
    const store = await preset(48_000);
    const { tracer, sent } = setup({ store });
    tracer.traceGeneration(call({ outcome: 'error', reason: 'connection' }));
    tracer.scoreTrace('run-1', { guard_pass: false });
    await tracer.flush();
    expect(sent).toHaveLength(0);
    expect(await store.get(monthKey(NOW))).toBe(48_000);
    expect(await day(store, 'dropped_budget')).toBe(2);
  });

  it('still sends a failure at 47,999', async () => {
    const store = await preset(47_999);
    const { tracer, sent } = setup({ store });
    tracer.traceGeneration(call({ outcome: 'error' }));
    await tracer.flush();
    expect(sent).toHaveLength(1);
  });

  it('caps one process at LANGFUSE_RUN_UNIT_CAP (the bake-off runs with 5000)', async () => {
    const { tracer, sent, store } = setup({ env: { ...KEYS, LANGFUSE_RUN_UNIT_CAP: '5' } });
    tracer.traceGeneration(call({ scores: { guard_pass: true } })); // 3 units
    tracer.traceGeneration(call()); // 2 more: 5, at the cap
    tracer.traceGeneration(call()); // would be 7
    await tracer.flush();
    expect(sent.filter((s) => s.url.endsWith('/traces'))).toHaveLength(2);
    expect(await day(store, 'dropped_cap')).toBe(1);
  });

  it('reads the month and the Sydney days back for the owner page', async () => {
    const store = await preset(41_000);
    const { tracer } = setup({ store });
    tracer.traceGeneration(call({ readerOptedOut: true }));
    await tracer.flush();
    const usage = await tracer.usage(7);
    expect(usage).toMatchObject({ month: '2026-12', unitsThisMonth: 41_000, mode: 'failures_only', limits: { plan: 50_000, soft: 40_000, hard: 48_000 } });
    expect(usage.days).toHaveLength(7);
    expect(usage.days[0]).toMatchObject({ date: '2026-12-13', dropped_optout: 1 });
    expect(usage.days[6].date).toBe('2026-12-07');
  });
});

describe('privacy', () => {
  it('sends nothing for a reader who opted out, only a count', async () => {
    const { tracer, sent, store } = setup();
    const id = tracer.traceGeneration(call({ readerOptedOut: true, sessionId: 'thread-9' }));
    tracer.scoreTrace(id, { accuracy: 1 }, { readerOptedOut: true });
    await tracer.flush();
    expect(sent).toHaveLength(0);
    expect(await store.get(monthKey(NOW))).toBe(0);
    expect(await day(store, 'dropped_optout')).toBe(2);
  });

  it('is metadata only: a prompt and an answer handed in never leave, whatever the environment says', async () => {
    // LANGFUSE_CAPTURE_CONTENT is the Langfuse SDKs' switch for sending prompts; here it changes nothing.
    const { tracer, sent } = setup({ env: { ...KEYS, LANGFUSE_CAPTURE_CONTENT: 'true' } });
    const handedText = { input: 'I hold 400 NVDA, jo@example.com', output: 'Hold it.', prompt: 'You are Lyra' };
    tracer.traceGeneration({ ...call({ scores: { guard_pass: true } }), ...handedText } as GenerationTrace);
    await tracer.flush();
    expect(sent).toHaveLength(2);
    const wire = JSON.stringify(sent.map((s) => s.body));
    for (const text of ['NVDA', 'Hold it', 'You are Lyra', 'jo@example.com']) expect(wire).not.toContain(text);
    expect(Object.keys(attrsOf(sent[0])).sort()).toEqual(
      [
        'langfuse.environment',
        'langfuse.observation.level',
        'langfuse.observation.metadata.component',
        'langfuse.observation.metadata.latency_ms',
        'langfuse.observation.metadata.outcome',
        'langfuse.observation.metadata.provider',
        'langfuse.observation.model.name',
        'langfuse.observation.type',
        'langfuse.observation.usage_details',
        'langfuse.release',
        'langfuse.trace.metadata.component',
        'langfuse.trace.metadata.outcome',
        'langfuse.trace.name',
        'langfuse.trace.tags',
      ].sort(),
    );
  });

  it('scrubs emails, phones, account ids and keys from every string that does leave', async () => {
    const { tracer, sent } = setup();
    tracer.traceGeneration(
      call({
        sessionId: 'user-42-thread',
        reason: 'refused for jo@example.com',
        promptVersion: 'chat@abc 0412 345 678',
        tags: ['reader:jo@example.com'],
        metadata: { email: 'jo@example.com', note: 'call +61 412 345 678', user_id: 'u-1', row: '3f2b9c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e', key: 'sk-lf-abcdefghijklmnop1234' },
      }),
    );
    await tracer.flush();
    const wire = JSON.stringify(sent[0].body);
    for (const leak of ['jo@example.com', '0412 345 678', '412 345 678', 'sk-lf-abcdefghijklmnop1234', '3f2b9c1e-4d5a', 'user-42-thread', 'u-1']) {
      expect(wire).not.toContain(leak);
    }
    const attrs = attrsOf(sent[0]);
    expect(attrs['langfuse.observation.metadata.note']).toBe('call [phone]');
    expect(attrs['langfuse.observation.metadata.row']).toBe('[id]');
    expect(attrs['langfuse.observation.metadata.key']).toBe('[secret]');
    expect(attrs['langfuse.observation.status_message']).toBe('refused for [email]');
    expect(attrs['langfuse.session.id']).toMatch(/^sess-[0-9a-f]{16}$/);
    expect(attrs).not.toHaveProperty('langfuse.observation.metadata.email');
    expect(attrs).not.toHaveProperty('langfuse.observation.metadata.user_id');
  });
});
