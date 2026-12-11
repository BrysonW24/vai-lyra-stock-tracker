import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFreePoolForTests } from '@/lib/ai/free-pool';
import { resetProviderBreakersForTests } from '@/lib/ai/gateway';
import { resetRateLimits } from '@/lib/ratelimit';
import { fetchLiveSmartMoney } from '@/lib/smart-money-live';

const cache = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/lib/cache', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/cache')>(),
  cacheGet: async () => cache.value,
  cacheSet: async (_key: string, value: unknown) => { cache.value = value; },
}));
vi.mock('@/lib/ai/audit', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/ai/audit')>(),
  recordAiRun: vi.fn(),
}));

const article = {
  headline: 'Example Orbit (EXOR) wins a Space Bureau launch contract',
  datetime: 1_765_400_000,
  url: 'https://example.com/launch',
  source: 'Example News',
};
const event = {
  ticker: 'EXOR',
  company: 'Example Orbit',
  backer: 'government',
  backerName: 'Space Bureau',
  catalyst: 'Wins a launch contract',
};

let models: string[];
let requests: string[];
let reply: () => Response;

beforeEach(() => {
  cache.value = null;
  resetFreePoolForTests();
  resetRateLimits();
  resetProviderBreakersForTests();
  for (const key of [
    'VERCEL', 'LYRA_FREE_POOL', 'CLOUDFLARE_AI_TOKEN', 'CLOUDFLARE_ACCOUNT_ID',
    'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN',
    'LYRA_FREE_PER_MINUTE', 'LYRA_FREE_PER_DAY', 'LYRA_FREE_GLOBAL_PER_DAY',
  ]) vi.stubEnv(key, '');
  for (const key of ['FINNHUB_API_KEY', 'GROQ_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GOOGLE_AI_KEY']) {
    vi.stubEnv(key, 'mock-key');
  }
  models = [];
  requests = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const host = new URL(url).hostname;
    requests.push(host);
    if (host === 'finnhub.io') return Response.json([article]);
    if (host === 'api.groq.com') {
      models.push(JSON.parse(String(init?.body)).model);
      return reply();
    }
    throw new Error('Unexpected upstream');
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function modelText(content: string): Response {
  return Response.json({ choices: [{ message: { content } }] });
}

describe('Smart Money free-only extraction', () => {
  it('tries each configured free model on exhaustion and makes no paid request', async () => {
    reply = () => new Response('', { status: 429, headers: { 'Retry-After': '60' } });
    const first = await fetchLiveSmartMoney();
    expect(first).toMatchObject({ status: 'headlines', headlines: [article] });
    expect(models).toEqual(['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b']);
    expect(await fetchLiveSmartMoney()).toEqual(first);
    expect(requests).toEqual(['finnhub.io', 'api.groq.com', 'api.groq.com', 'api.groq.com']);
  });

  it('returns the linked headlines with only paid model keys present', async () => {
    vi.stubEnv('GROQ_API_KEY', '');
    expect(await fetchLiveSmartMoney()).toMatchObject({ status: 'headlines', headlines: [article] });
    expect(requests).toEqual(['finnhub.io']);
  });

  it.each([
    'malformed output',
    JSON.stringify([{ ...event, catalyst: 'You should buy EXOR now.' }]),
    JSON.stringify([{ ...event, catalyst: 'EXOR will reach $500.' }]),
    JSON.stringify([{ ...event, catalyst: 'Wins a $500 contract' }]),
  ])('omits invalid extraction %s', async (content) => {
    reply = () => modelText(content);
    expect(await fetchLiveSmartMoney()).toMatchObject({ status: 'headlines', headlines: [article] });
    expect(requests).toEqual(['finnhub.io', 'api.groq.com']);
  });

  it('keeps the headlines on provider timeout', async () => {
    reply = () => { throw new DOMException('Mock provider timeout', 'TimeoutError'); };
    expect(await fetchLiveSmartMoney()).toMatchObject({ status: 'headlines', headlines: [article] });
    expect(requests).toEqual(['finnhub.io', 'api.groq.com', 'api.groq.com', 'api.groq.com']);
  });

  it('shares a concurrent refresh and caches a valid sourced extraction', async () => {
    reply = () => modelText(JSON.stringify([event]));
    const [first, second] = await Promise.all([fetchLiveSmartMoney(), fetchLiveSmartMoney()]);
    expect(first).toMatchObject({
      status: 'extracted',
      items: [{ ...event, url: article.url, source: article.source, date: new Date(article.datetime * 1000).toISOString() }],
    });
    expect(second).toEqual(first);
    expect(await fetchLiveSmartMoney()).toEqual(first);
    expect(requests).toEqual(['finnhub.io', 'api.groq.com']);
  });

  it.each(['extracted', 'headlines'] as const)('keeps the Finnhub read time across %s cache hits', async (status) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T21:00:00.000Z'));
    reply = () => {
      vi.setSystemTime(new Date('2026-12-10T21:00:01.000Z'));
      return modelText(status === 'extracted' ? JSON.stringify([event]) : 'invalid JSON');
    };
    const read = await fetchLiveSmartMoney();
    expect(read).toMatchObject({ status, readAt: '2026-12-10T21:00:00.000Z' });

    vi.setSystemTime(new Date('2026-12-10T21:00:10.000Z'));
    expect(await fetchLiveSmartMoney()).toEqual(read);
    expect(requests).toEqual(['finnhub.io', 'api.groq.com']);
  });

  it('has no source read timestamp when Finnhub is unavailable', async () => {
    vi.stubEnv('FINNHUB_API_KEY', '');
    expect(await fetchLiveSmartMoney()).toEqual({ status: 'unavailable' });
    expect(requests).toEqual([]);
  });

  it('caches a valid empty extraction', async () => {
    reply = () => modelText('[]');
    expect(await fetchLiveSmartMoney()).toMatchObject({ status: 'extracted', items: [] });
    expect(await fetchLiveSmartMoney()).toMatchObject({ status: 'extracted', items: [] });
    expect(requests).toEqual(['finnhub.io', 'api.groq.com']);
  });
});
