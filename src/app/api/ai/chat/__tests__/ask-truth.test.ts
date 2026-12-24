/**
 * The Ask faults from the walk of 17 Dec on Solo (v0.474.0), end to end with the model stubbed out:
 * "What does the market look like today?" was answered "a placeholder illustration", "Which names
 * are strongest today?" named four over three rows, and its first next step asked it again. And the
 * walk of 18 Dec (v0.491.0): rows in the text's order, an unclear note, a next step for what was listed.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import type { DashboardData } from '@/types/scanner';

const mocks = vi.hoisted(() => ({
  body: {} as Record<string, unknown>,
  data: null as unknown,
  answerWith: vi.fn(),
  closeSetups: null as unknown,
  history: vi.fn(),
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
// A company named in a question has its accounts and insider trades read: never from the network in a test.
vi.mock('@/lib/sec/read', async (original) => ({ ...(await original<object>()), readSecCompany: async () => null }));
vi.mock('@/lib/emerging-winner/insider-filings', async (original) => ({ ...(await original<object>()), getInsiderFilingsKept: async () => null }));
vi.mock('@/lib/market-context-live', async () => {
  const { demoMarketContext } = await import('@/lib/market-context');
  return { getMarketContextLive: async () => ({ ...demoMarketContext, source: 'sample' }) };
});
vi.mock('@/lib/updates/solo-read', () => ({ soloCloseSetups: async () => mocks.closeSetups }));
// The engine's own 30-day line is tested with the engine: no case here reaches a price source.
vi.mock('@/lib/live-signals', async (original) => ({ ...(await original<object>()), buildScoreHistory: mocks.history }));

import { demoDashboardData } from '@/lib/demo-data';
import { POST } from '../route';

interface Reply {
  ok: boolean;
  text?: string;
  rows?: Array<{ symbol: string; score: number }>;
  note?: string[];
  said?: string;
  chart?: { symbol: string; scores: number[]; lastDay: string };
  suggestions?: string[];
}

const ask = async (question: string): Promise<Reply> => {
  mocks.body = { messages: [{ role: 'user', content: question }], ai: { mode: 'hosted', provider: 'openai', apiKey: '' } };
  return (await (await POST({} as NextRequest)).json()) as Reply;
};
const answers = (text: string) => mocks.answerWith.mockResolvedValue({ ok: true, text, provider: 'groq', model: 'openai/gpt-oss-120b', usage: null, costUsd: 0, via: 'free_pool' });
const shown = (): string => (mocks.answerWith.mock.calls.at(-1)?.[2] as { system: string }).system;

const STRONG = [{ symbol: 'SWKS', score: 95 }, { symbol: 'TSM', score: 80 }, { symbol: 'ENTG', score: 75 }, { symbol: 'VRT', score: 75 }];
// Solo's Radar on 18 Dec: the names scored today, a handful, not every name in the read.
const RADAR = demoDashboardData.signals.filter((s) => ['AMD', 'MSFT', 'NVDA'].includes(s.symbol)).map((s) => ({ ...s, sample: false }));
const FIGURES = [{ title: 'The session', lines: ['Prices for 58 of the 62 names Lyra lists.', '21 closed higher, 33 lower, 4 flat.', 'Middle move -0.6%.'] }];

describe('Ask on Solo tells the truth about its figures, rows and next steps', () => {
  beforeEach(() => {
    mocks.data = { ...demoDashboardData, mode: 'solo', portfolio: [], watchlist: [] } as DashboardData;
    mocks.closeSetups = { session: '2026-12-16', strong: STRONG, covered: STRONG.map((row) => row.symbol), figures: FIGURES };
    mocks.answerWith.mockReset();
    mocks.history.mockReset().mockResolvedValue([]);
  });

  it('shows the model the market read Solo holds, and turns a "placeholder illustration" reply into the plain fallback', async () => {
    answers("Lyra's figures are live right now. It’s just a placeholder illustration and doesn’t reflect today’s actual market conditions.\nFOLLOW_UPS: What does the score mean?");
    const reply = await ask('What does the market look like today?');
    expect(shown()).toContain('- The session: Prices for 58 of the 62 names Lyra lists. 21 closed higher, 33 lower, 4 flat. Middle move -0.6%.');
    expect(reply.ok).toBe(true);
    expect(reply.text).toMatch(/^I can only speak to the last scan\. Lyra's figures are as of the last scan/);
    expect(reply.text).not.toMatch(/placeholder|illustration/i);
  });

  it('lets an answer say the market strip is sample, because it is', async () => {
    answers('21 of the names Lyra lists closed higher and 33 lower.\nThe market strip on screen is sample data, so I have not quoted it.');
    const reply = await ask('What does the market look like today?');
    expect(reply.text).toBe('21 of the names Lyra lists closed higher and 33 lower.\nThe market strip on screen is sample data, so I have not quoted it.');
  });

  it('gives every name in the text a row or a reason, and never offers the question just asked again', async () => {
    const full = 'The strongest setups today are:\n- SWKS with a score of 95\n- TSM with a score of 80\n- ENTG with a score of 75\n- VRT with a score of 75';
    answers(full);
    const reply = await ask('Which names are strongest today?');
    expect(reply.rows?.map(({ symbol }) => symbol)).toEqual(['SWKS', 'TSM', 'ENTG']);
    // Each name once: the sentence, its rows, and VRT with its score in the line under them. The whole answer goes back with the next question.
    expect(reply.text).toBe('The strongest setups today are:');
    expect(reply.note).toEqual(['Then VRT 75.']);
    expect(reply.said).toBe(full);
    expect(reply.suggestions).not.toContain('Which names are strong setups right now?');
    expect(reply.suggestions?.length).toBeGreaterThan(0);
  });

  it('keeps a list whose figures are not the scores in its rows, so a score is never read as the days', async () => {
    // The days are in the read, so the answer may give them.
    mocks.closeSetups = { session: '2026-12-16', strong: STRONG, covered: STRONG.map((row) => row.symbol), figures: [{ title: 'Reporting soon', lines: ['SWKS reports in 12 days.', 'TSM reports in 30 days.'] }] };
    const days = 'Days until each reports:\n- SWKS 12\n- TSM 30';
    answers(days);
    const reply = await ask('How many days until SWKS and TSM report?');
    expect(reply.text).toBe(days);
    expect(reply.rows?.map(({ symbol, score }) => `${symbol} ${score}`)).toEqual(['SWKS 95', 'TSM 80']);
    expect(reply.said).toBeUndefined();
  });

  it.each([
    ['asked about', 'What do NVDA, AMD, TSM, MU and AVGO score?', 'They score:'],
    ['held', 'How are my holdings scoring?', 'Your holdings score:'],
  ])('never drops a name the reader %s: three rows, then the rest with their scores', async (_, question, lead) => {
    const scores = { TSM: 80, AVGO: 66, AMD: 58, NVDA: 41, MU: 35 };
    const [row] = demoDashboardData.signals;
    mocks.data = {
      ...demoDashboardData, mode: 'solo', portfolio: [], watchlist: [],
      signals: Object.entries(scores).map(([symbol, score]) => ({ ...row, symbol, score, status: 'no_signal' as const, sample: false })),
    } as DashboardData;
    mocks.closeSetups = null;
    answers(`${lead}\n${Object.entries(scores).map(([symbol, score]) => `- ${symbol}: ${score}`).join('\n')}`);
    const reply = await ask(question);
    expect(reply.text).toBe(lead);
    expect(reply.rows?.map(({ symbol, score }) => `${symbol} ${score}`)).toEqual(['TSM 80', 'AVGO 66', 'AMD 58']);
    expect(reply.note).toEqual(['Then NVDA 41 and MU 35.']);
  });

  it('the walk of 18 Dec: strong setups first by score, one plain line for the rest, and no step asking for what was listed', async () => {
    mocks.data = { ...demoDashboardData, mode: 'solo', portfolio: [], watchlist: [], signals: RADAR } as DashboardData;
    mocks.closeSetups = { session: '2026-12-16', strong: STRONG, covered: [...STRONG.map((row) => row.symbol), 'AMD', 'CRWV', 'MSFT', 'NVDA'], figures: FIGURES };
    answers('Strong setups at the close were ENTG, SWKS, TSM and VRT, all new this session.\nWatch setups included AMD, MSFT and NVDA, and CRWV led the rises.');
    const reply = await ask('What does the market look like today?');
    // Updates' order: SWKS 95, TSM 80, ENTG 75, VRT 75 - not the order the text happens to name them in.
    expect(reply.rows?.map(({ symbol, score }) => `${symbol} ${score}`)).toEqual(['SWKS 95', 'TSM 80', 'ENTG 75']);
    // CRWV is in the read but not on Solo's Radar (the names scored today), so the line never sends it there.
    expect(reply.note).toEqual(['The others have no row here.']);
    expect(reply.said).toBeUndefined();
    expect(reply.suggestions).not.toContain('Which names are strong setups right now?');
    expect(reply.suggestions?.length).toBeGreaterThan(0);
  });

  it('sends the other names to Radar only when they are on it', async () => {
    mocks.data = { ...demoDashboardData, mode: 'solo', portfolio: [], watchlist: [], signals: RADAR } as DashboardData;
    mocks.closeSetups = { session: '2026-12-16', strong: STRONG.slice(0, 3), covered: ['SWKS', 'TSM', 'ENTG'], figures: FIGURES };
    answers('Strong setups at the close were ENTG, SWKS and TSM.\nAMD, MSFT and NVDA are forming.');
    const reply = await ask('Which names are strongest today?');
    expect(reply.rows?.map(({ symbol }) => symbol)).toEqual(['SWKS', 'TSM', 'ENTG']);
    expect(reply.note).toEqual(['The rest are on Radar.']);
  });

  describe('the 30-day chart under an answer', () => {
    const days = (scores: number[], from = '2026-11-16') => scores.map((score, i) => ({ day: new Date(Date.parse(from) + i * 10 * 86_400_000).toISOString().slice(0, 10), score }));

    it("draws the first name's own line, ending on the score in its row", async () => {
      mocks.history.mockResolvedValue(days([62, 80, 88, 95]));
      answers('SWKS scores 95 and TSM 80.');
      const reply = await ask('Which names are strongest today?');
      expect(mocks.history).toHaveBeenCalledWith('SWKS');
      expect(reply.chart).toEqual({ symbol: 'SWKS', scores: [62, 80, 88, 95], lastDay: '2026-12-16' });
    });

    it.each([
      ['it ends on another score', days([62, 80, 88, 94])],
      ['it spans less than the month it names', days([88, 95])],
      ['there is no history', []],
    ])('draws nothing when %s', async (_, history) => {
      mocks.history.mockResolvedValue(history);
      answers('SWKS scores 95 and TSM 80.');
      expect((await ask('Which names are strongest today?')).chart).toBeUndefined();
    });

    it('still answers when the prices cannot be read', async () => {
      mocks.history.mockRejectedValue(new Error('no prices'));
      answers('SWKS scores 95 and TSM 80.');
      const reply = await ask('Which names are strongest today?');
      expect(reply).toMatchObject({ ok: true, text: 'SWKS scores 95 and TSM 80.' });
      expect(reply.chart).toBeUndefined();
    });
  });

  it('adds nothing when every name the text gives has its row', async () => {
    answers('SWKS scores 95 and TSM 80.');
    const reply = await ask('Which names are strongest today?');
    expect(reply.text).toBe('SWKS scores 95 and TSM 80.');
    expect(reply.rows?.map(({ symbol }) => symbol)).toEqual(['SWKS', 'TSM']);
  });
});
