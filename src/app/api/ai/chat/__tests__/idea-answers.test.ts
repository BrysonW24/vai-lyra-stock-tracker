/** "Should I buy it?", "Buy it for me" and "What is new on the radar?", end to end: answered by code, and no model asked. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import type { DashboardData } from '@/types/scanner';

const mocks = vi.hoisted(() => ({ body: {} as Record<string, unknown>, data: null as unknown, answerWith: vi.fn(), ideas: vi.fn() }));
vi.mock('@/lib/ai/idea-live', () => ({ readAskIdeas: mocks.ideas }));
vi.mock('@/lib/api/ai-guard', () => ({ guardAiRoute: async () => ({ ok: true, body: mocks.body, authenticated: false, aiIncluded: false, identity: 'ip:203.0.113.7' }) }));
vi.mock('@/lib/ai/free-pool', () => ({ freePoolAvailable: () => true, poolTargets: () => [{ provider: 'groq', model: 'openai/gpt-oss-120b' }] }));
vi.mock('@/lib/ai/answer', () => ({ answerWith: mocks.answerWith }));
vi.mock('@/lib/ai/audit', () => ({ recordAiRun: vi.fn(), hashInput: () => 'hash' }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => mocks.data }));
vi.mock('@/lib/trading/practice-evidence', () => ({ readPracticeEvidence: async () => ({ reasons: [], count: null, risk: { fact: 'It made a loss last year.', from: 'Annual report.' } }) }));

import { demoDashboardData } from '@/lib/demo-data';
import { POST } from '../route';

const ask = async (question: string, extra: Record<string, unknown> = {}) => {
  mocks.body = { messages: [{ role: 'user', content: question }], ai: { mode: 'free', provider: 'openai', apiKey: '' }, ...extra };
  return (await (await POST({} as NextRequest)).json()) as { text: string; idea?: { symbol: string }; tryStep?: { label: string }; logStep?: { symbol: string }; action?: unknown };
};

beforeEach(() => {
  mocks.answerWith.mockReset();
  mocks.ideas.mockReset();
  const [first] = demoDashboardData.signals;
  const strong = { ...first!, sample: false, status: 'strong_setup' as const, close: 100, scoredOn: 'daily' as const, volumeRatio: 2, distanceFromLow: 40, priceVsSma50: 4 };
  mocks.data = { ...demoDashboardData, mode: 'solo', unavailable: false, portfolio: [], watchlist: [], signals: [{ ...strong, symbol: 'NVDA', companyName: 'NVIDIA', score: 90 }, { ...strong, symbol: 'AMD', companyName: 'Advanced Micro Devices', score: 80 }] } as DashboardData;
});

describe('an answer about one name', () => {
  it.each(['Should I buy NVDA?', 'Buy 20 NVDA for me'])('offers a pretend trade, then the reader\'s own: %s', async (question) => {
    const reply = await ask(question);
    expect(reply).toMatchObject({ idea: { symbol: 'NVDA' }, tryStep: { label: 'Try it with pretend money' }, logStep: { symbol: 'NVDA' } });
    expect(reply.action).toBeUndefined();
    expect(mocks.answerWith).not.toHaveBeenCalled();
  });

  it('keeps the log step and drops the pretend trade for a name with no score yet', async () => {
    const real = mocks.data as DashboardData;
    mocks.data = { ...real, signals: real.signals.map((row) => ({ ...row, score: Number.NaN })) };
    const reply = await ask('Should I buy NVDA?');
    expect(reply).toMatchObject({ idea: { symbol: 'NVDA' }, logStep: { symbol: 'NVDA' } });
    expect(reply.tryStep).toBeUndefined();
  });

  it('says a listed name was not scanned, and offers only the reader\'s own trade', async () => {
    const reply = await ask('Should I buy SNOW?');
    expect(reply.text).toContain('Lyra has not scanned SNOW, so there is no evidence for or against it here.');
    expect(reply.idea).toBeUndefined();
    expect(reply.tryStep).toBeUndefined();
    expect(reply.logStep?.symbol).toBe('SNOW');
    expect(mocks.answerWith).not.toHaveBeenCalled();
  });

  it('never says that of a sample or a failed read', async () => {
    const real = mocks.data as DashboardData;
    for (const over of [{ mode: 'demo' }, { unavailable: true }]) {
      mocks.data = { ...real, ...over };
      expect((await ask('Should I buy SNOW?')).text).not.toContain('has not scanned');
    }
  });

  it('keeps the plain refusal where there is no name to show', async () => {
    const reply = await ask('Should I buy NVDA or AMD?');
    expect(reply.idea).toBeUndefined();
    expect(reply.text).toMatch(/^Lyra is research only/);
  });

  it('says when nothing is new, with the radar to open and no model asked', async () => {
    const real = mocks.data as DashboardData;
    mocks.data = { ...real, signals: real.signals.map((row) => ({ ...row, status: 'watchlist_setup', scoredDay: '2026-12-23' })) };
    const reply = await ask('What is new on the radar today?');
    expect(reply).toMatchObject({ text: expect.stringMatching(/^Nothing new worth a look today\.\nLyra checked 2 names/), link: { label: 'Open radar', href: '/radar' } });
    expect(reply.idea).toBeUndefined();
    expect(mocks.answerWith).not.toHaveBeenCalled();
  });

  it('leads with a name a device\'s own book has not got, and says so only when the book was sent', async () => {
    const sent = await ask('What is new on the radar today?', { soloContext: { holdings: [{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }], watchlist: [] } });
    expect(sent.idea?.symbol).toBe('AMD');
    expect(sent.text).toContain('You do not hold or watch it.');
    const kept = await ask('What is new on the radar today?', { soloContext: { withheld: true, holdings: [], watchlist: [] } });
    expect(kept.idea?.symbol).toBe('NVDA');
    expect(kept.text).not.toContain('hold or watch');
    expect(mocks.answerWith).not.toHaveBeenCalled();
  });

  it('asks the rule Home uses where there is a database, with only the names that were sent', async () => {
    mocks.data = { ...(mocks.data as DashboardData), mode: 'supabase' };
    mocks.ideas.mockResolvedValue({ state: 'ready', picks: [], lookedAt: 98, unchecked: 0, pricesOn: '2026-12-23' });
    const reply = await ask('What is new on the radar today?', { soloContext: { holdings: [{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }], watchlist: [] } });
    // The scan holds a strong setup, and Home would still show none today.
    expect(reply.text).toContain('Nothing new worth a look today.\nLyra checked 98 companies');
    expect(mocks.ideas).toHaveBeenCalledWith(false, ['NVDA'], expect.any(Date));
    expect(mocks.answerWith).not.toHaveBeenCalled();
  });

  it('names no company, and asks no model, when that choice could not be read', async () => {
    mocks.data = { ...(mocks.data as DashboardData), mode: 'supabase' };
    mocks.ideas.mockResolvedValue({ state: 'failed' });
    const reply = await ask('What is new on the radar today?');
    expect(reply.text).toBe("Today's idea could not be read just now.");
    expect(mocks.answerWith).not.toHaveBeenCalled();
  });
});
