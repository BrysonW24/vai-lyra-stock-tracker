/** The route hands Ask the reader's own words, so a name past the two hundredth is still found on a scan of 650. */
import { expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import type { DashboardData, SignalRow } from '@/types/scanner';

const mocks = vi.hoisted(() => ({
  body: {} as Record<string, unknown>,
  data: null as unknown,
  answerWith: vi.fn(),
}));

vi.mock('@/lib/api/ai-guard', () => ({
  guardAiRoute: async () => ({ ok: true, body: mocks.body, authenticated: false, aiIncluded: false, identity: 'ip:203.0.113.7' }),
}));
vi.mock('@/lib/ai/free-pool', () => ({
  freePoolAvailable: () => true,
  poolTargets: () => [{ provider: 'groq', model: 'openai/gpt-oss-120b' }],
}));
vi.mock('@/lib/ai/answer', () => ({ answerWith: mocks.answerWith }));
vi.mock('@/lib/ai/audit', () => ({ recordAiRun: vi.fn(), hashInput: () => 'hash' }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => null, buildConstraintsBlock: () => '' }));
vi.mock('@/lib/ai/question-signals', async (original) => ({ ...(await original<object>()), recordQuestionSignal: () => {} }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => mocks.data }));
vi.mock('@/lib/market-context-live', async () => {
  const { demoMarketContext } = await import('@/lib/market-context');
  return { getMarketContextLive: async () => ({ ...demoMarketContext, source: 'sample' }) };
});
vi.mock('@/lib/updates/solo-read', () => ({ soloCloseSetups: async () => null }));
vi.mock('@/lib/live-signals', async (original) => ({ ...(await original<object>()), buildScoreHistory: async () => [] }));
// No headlines and no filings: never the network here.
vi.mock('@/lib/intelligence-live', async (original) => ({ ...(await original<object>()), getIntelligenceLive: async () => ({ source: 'live', updatedAt: null, hypeMap: {}, feed: [] }) }));
vi.mock('@/lib/sec/read', async (original) => ({ ...(await original<object>()), readSecCompany: async () => null }));
vi.mock('@/lib/emerging-winner/insider-filings', async (original) => ({ ...(await original<object>()), getInsiderFilingsKept: async () => null }));

import { demoDashboardData } from '@/lib/demo-data';
import { POST } from '../route';

const ask = async (question: string): Promise<unknown> => {
  mocks.body = { messages: [{ role: 'user', content: question }], ai: { mode: 'hosted', provider: 'openai', apiKey: '' } };
  return (await POST({} as NextRequest)).json();
};
/** Everything the model would have been shown on the last call. */
const sent = (): string => {
  const call = mocks.answerWith.mock.calls.at(-1)?.[2] as { system: string; prompt?: string };
  return `${call.system}\n${call.prompt ?? ''}`;
};

it('a company far down a scan of 650 names is found from the question', async () => {
  const signals = Array.from({ length: 650 }, (_, i) => ({ ...demoDashboardData.signals[0], symbol: `C${i + 1}`, companyName: `Halden${i + 1} Works`, sample: false }) as SignalRow);
  mocks.data = { ...demoDashboardData, generatedFrom: 'supabase', mode: 'supabase', portfolio: [], watchlist: [], signals } as DashboardData;
  mocks.answerWith.mockResolvedValue({ ok: true, text: 'Yes, Lyra covers it.', provider: 'groq', model: 'openai/gpt-oss-120b', usage: null, costUsd: 0, via: 'free_pool' });
  await ask('Does Lyra cover Halden640?');
  expect(sent()).toContain('SCANNED SYMBOLS (650 in all');
  expect(sent()).toContain('on the scan: C640.');
});
