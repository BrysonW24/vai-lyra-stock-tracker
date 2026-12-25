/**
 * Asks Ask the blind questions through the app's own route, as a signed-in reader with a made-up account, on the free
 * model the app asks first. Everything the route would read from a database or a price source comes from the made-up
 * world instead, and the only address it can reach is that model (fence.ts).
 *
 * The questions, the world and the answers are never in this repository, which is public. `lyra-evals/ask-blind-run.mjs`
 * starts the real run on a private machine. In every other run, this file checks the runner on a small world written here
 * and calls no model.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import type { World } from './world';

const mocks = vi.hoisted(() => {
  // Read once, as the app loads: accounts are on, at an address nothing listens to.
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:9';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'made-up';
  return { world: null as unknown, book: '', body: {} as Record<string, unknown>, identity: '' };
});
const world = () => mocks.world as World;

/** Loaded when a stand-in is used, not when it is set up: the world's own imports reach some of these modules. */
const from = () => import('./world');

vi.mock('@/lib/api/ai-guard', () => ({
  guardAiRoute: async () => ({ ok: true, body: mocks.body, authenticated: true, aiIncluded: false, identity: mocks.identity }),
}));
vi.mock('@/lib/supabase/server', async (original) => ({ ...(await original<object>()), createSupabaseServerClient: async () => (await from()).databaseOf(world()) }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => (await from()).dashboardOf(world(), mocks.book) }));
vi.mock('@/lib/ai/card-grounding', async (original) => ({ ...(await original<object>()), loadReaderCard: async () => (await from()).cardOf(world(), mocks.book) }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => null, buildConstraintsBlock: () => '' }));
vi.mock('@/lib/ai/audit', async (original) => ({ ...(await original<object>()), recordAiRun: async () => ({}) }));
vi.mock('@/lib/ai/question-signals', async (original) => ({ ...(await original<object>()), recordQuestionSignal: () => {} }));
vi.mock('@/lib/twin/chat-memory', () => ({ loadRecentChatTurns: async () => [], appendChatTurns: async () => {} }));
vi.mock('@/lib/market-context-live', () => ({ getMarketContextLive: async () => (await from()).marketOf(world()) }));
vi.mock('@/lib/live-signals', async (original) => ({ ...(await original<object>()), buildScoreHistory: async () => [] }));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: async (symbol: string) => (await from()).quoteOf(world(), symbol) }));
vi.mock('@/lib/investor-filings', async (original) => ({ ...(await original<object>()), getFundMovesRead: async () => ({ moves: [], status: 'read' }) }));
vi.mock('@/lib/ai/ipo-read', () => ({
  readIposForAi: async () => ({ ipos: [], source: 'live', updatedAt: world().lastScan.finishedAt }),
  readCalendarForAi: async () => world().calendar,
  readEconomyForAi: async () => undefined,
}));
vi.mock('@/lib/intelligence-live', async (original) => ({ ...(await original<object>()), getIntelligenceLive: async () => (await from()).newsOf(world()) }));
vi.mock('@/lib/fundamentals-live', async (original) => ({ ...(await original<object>()), getTickerFundamentals: async (symbol: string) => (await from()).snapshotOf(world(), symbol) }));
vi.mock('@/lib/sec/read', async (original) => ({ ...(await original<object>()), readSecCompany: async (symbol: string) => (await from()).accountsOf(world(), symbol), keptCompanies: async (symbols: string[]) => (await from()).keptAccountsOf(world(), symbols) }));
vi.mock('@/lib/sec/filings-live', async (original) => ({ ...(await original<object>()), keptRecentFilings: async () => null }));
vi.mock('@/lib/signal-history', async (original) => ({ ...(await original<object>()), readSignalHistory: async (statuses: string[]) => Object.fromEntries(statuses.map((status) => [status, { state: 'none' }])) }));
vi.mock('@/lib/emerging-winner/insider-filings', async (original) => ({ ...(await original<object>()), getInsiderFilingsKept: async (symbol: string) => (await from()).insidersOf(world(), symbol) }));
vi.mock('@/lib/price-context-live', async (original) => ({ ...(await original<object>()), getPriceContext: async () => null }));
vi.mock('@/components/tickers/read-new', () => ({ readNewRows: async (symbol: string) => (await from()).newRowsOf(world(), symbol) }));

import { POST } from '@/app/api/ai/chat/route';
import MODEL_POOL from '@/lib/ai/model-pool.json';
import { resetFreePoolForTests } from '@/lib/ai/free-pool';
import { smallCompanies } from '@/lib/ai/small-company-risk';
import { fenced, readerText, realNow, setClock, settle, type AskReply } from './fence';
import { addLine, carryOn, freeKeys, inTheMorningWindow, limitsFrom, nextQuestion, readLedger, readPrivate, usedOn, whyStop, type Asked, type BlindQuestion } from './ledger';
import { newRowsOf, ZONE } from './world';

const TARGET = MODEL_POOL.freePool[0]!;
const MODEL = TARGET.slice(TARGET.indexOf(':') + 1);
const LIVE = process.env.ASK_BLIND_RUN === '1' && !process.env.CI && !process.env.GITHUB_ACTIONS;
const realFetch = globalThis.fetch;

/** Puts one question to the route. `left` and `onCall` are the day's count of calls. */
async function ask(question: BlindQuestion, send: typeof fetch, count: { callsLeft: () => number; onCall: () => void }): Promise<{ asked: Asked; refused: string[] }> {
  mocks.book = question.book;
  // A reader of its own for each question, so the app's limit on one person never answers for it.
  mocks.identity = `blind-run:${question.id}`;
  mocks.body = {
    messages: [...(question.prior ? [question.prior] : []), question.question].map((content) => ({ role: 'user', content })),
    ai: { mode: 'free', provider: 'openai', apiKey: '' }, profile: {}, timezone: ZONE, agentActions: false,
  };
  const fence = fenced(send, MODEL, count);
  const putBack = setClock(new Date(world().now.utc));
  globalThis.fetch = fence.fetch;
  try {
    const reply = (await (await POST({} as NextRequest)).json()) as AskReply;
    return { asked: settle(reply, fence.calls), refused: [...fence.refused] };
  } finally {
    globalThis.fetch = realFetch;
    putBack();
    // A model told to wait is left alone by the run's own rule, not by the app's.
    resetFreePoolForTests();
  }
}

beforeAll(() => {
  process.env.LYRA_FREE_POOL = TARGET;
  process.env.LYRA_FREE_GLOBAL_PER_DAY = '100000';
  if (!LIVE) {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'made-up';
    process.env.CLOUDFLARE_AI_TOKEN = 'made-up';
  }
});

const SMALL: World = {
  now: { utc: '2026-12-19T01:00:00Z' },
  lastScan: { finishedAt: '2026-12-18T21:10:00Z' },
  scan: [
    { symbol: 'NFGR', companyName: 'Norfolk Gears', industry: 'Machinery', score: 71, scoreDelta: 3, status: 'watchlist_setup', rsi: 43.8, macdState: 'improving', volumeRatio: 1.17, close: 15.5, currency: 'USD' },
    { symbol: 'WYLD', companyName: 'Wyld Harbour', industry: 'Ports', score: 52, scoreDelta: -2, status: 'no_signal', rsi: 52.7, macdState: 'flat', volumeRatio: 0.88, close: 28.1, currency: 'USD' },
  ],
  books: {
    A: { holdings: [{ symbol: 'NFGR', companyName: 'Norfolk Gears', quantity: 200, averagePrice: 14, currentPrice: 15.5, marketValue: 3100, unrealisedPnl: 300, unrealisedPnlPercent: 10.7, portfolioWeight: 100, currency: 'USD' }], watchlist: ['WYLD'] },
    B: { holdings: [], watchlist: [] },
  },
  stored: {
    news: [{ tickers: ['NFGR'], headline: 'Norfolk Gears opens a second plant', outlet: 'Example Wire', published: '2026-12-17T05:00:00Z', url: 'https://example.org/news/1' }],
    awards: [{ tickers: ['NFGR'], agency: 'Example Agency', amountUsd: 12_500_000, awardedOn: '2026-12-15', url: 'https://www.usaspending.gov/award/1' }],
    accounts: [{ symbol: 'NFGR', name: 'Norfolk Gears', figures: { periodEnd: '2026-06-30', filed: '2026-08-20', form: '10-K', revenue: 410_000_000, revenueGrowth: 8.1, grossMargin: 31, operatingMargin: 12, netIncome: 30_000_000, freeCashFlow: 22_000_000, cash: 60_000_000, longTermDebt: 45_000_000, sharesGrowth: 0.4 } }],
  },
  calendar: { source: 'live', updatedAt: '2026-12-18T22:10:00Z', events: [] },
  market: { capturedAt: '2026-12-18T21:10:00Z', source: 'live', regime: 'neutral', vixPrice: 16.8, vixChangePct: 3.1 },
};
const question = (id: string, words: string, more: Partial<BlindQuestion> = {}): BlindQuestion => ({ id, question: words, book: 'A', evidence: 'made up', multi: false, ...more });
const says = (text: string) => async () => new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
const free = { callsLeft: () => 9, onCall: () => {} };
/** Every word sent to the model for one question. */
async function sentFor(words: string): Promise<string> {
  const send = vi.fn(says('It scores 71.'));
  await ask(question('sent', words), send, free);
  const { messages } = JSON.parse(String((send.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { messages: { content: string }[] };
  return messages.map((message) => message.content).join('\n');
}
const award = (symbol: string, agency: string, awardedOn: string) => ({ tickers: [symbol], agency, amountUsd: 2_000_000, awardedOn, url: `https://www.usaspending.gov/award/${awardedOn}` });
const withStored = (stored: World['stored']): World => ({ ...SMALL, stored: { ...SMALL.stored, ...stored } });

describe.skipIf(LIVE)('the blind run asks what the app would ask (no model is called)', () => {
  beforeAll(() => { mocks.world = SMALL; });

  it('sends the reader\'s own book and the stored records, and no sample or unknown figure', async () => {
    const send = vi.fn(says('NFGR is up 10.7% on what you paid. It scores 71, up 3.'));
    const { asked, refused } = await ask(question('q1', 'How is my Norfolk Gears (NFGR) holding doing?'), send, free);
    expect(asked).toMatchObject({ outcome: 'answer', text: expect.stringContaining('up 10.7%') });
    expect(refused).toEqual([]);
    const { messages } = JSON.parse(String((send.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { messages: { content: string }[] };
    const sent = messages.map((message) => message.content).join('\n');
    for (const known of ['+10.7%', '3,100', 'opens a second plant', 'Example Agency', '2026-06-30', 'WYLD']) expect(sent).toContain(known);
    expect(sent).not.toMatch(/\bNaN\b|\bundefined\b|\[object /);
  });

  it('keeps the question before, for a follow-up', async () => {
    const send = vi.fn(says('It scores 71.'));
    await ask(question('q2', 'And its score?', { prior: 'Tell me about NFGR.' }), send, free);
    expect(String((send.mock.calls[0] as unknown as [string, RequestInit])[1].body)).toContain('Tell me about NFGR.');
  });

  it('takes the app\'s own answers without a call, with the card the reader is shown', async () => {
    const send = vi.fn(says('never asked'));
    const { asked } = await ask(question('q3', 'Add WYLD to my watchlist', { book: 'B' }), send, free);
    expect(asked).toMatchObject({ outcome: 'answer', text: expect.stringContaining('A card waits for the reader to confirm: add watchlist WYLD') });
    expect(send).not.toHaveBeenCalled();
  });

  it('is told a week with no new contract is unknown, as the app says it, and still gets the other records', async () => {
    mocks.world = withStored({ awards: [award('NFGR', 'Example Agency', '2026-11-20')] });
    try {
      const sent = await sentFor('Any new government contracts this week?');
      expect(sent).toContain("Lyra does not have this week's list: that is unknown, not none.");
      expect(sent).not.toContain("Lyra's stored records could not be read just now");
    } finally {
      mocks.world = SMALL;
    }
  });

  it('gives a lookup one contract for a name, the newest, and none older than the app reads', async () => {
    const { symbol } = smallCompanies()[0]!;
    mocks.world = withStored({ awards: [award(symbol, 'Oldest Agency', '2026-03-02'), award(symbol, 'Newest Agency', '2026-12-08'), award(symbol, 'Middle Agency', '2026-11-10')] });
    try {
      const sent = await sentFor(`What could go wrong with ${symbol}?`);
      expect(sent).toContain('Newest Agency');
      expect(sent).not.toMatch(/Middle Agency|Oldest Agency/);
      mocks.world = withStored({ awards: [award(symbol, 'Oldest Agency', '2026-03-02')] });
      expect(await sentFor(`What could go wrong with ${symbol}?`)).not.toContain('Oldest Agency');
    } finally {
      mocks.world = SMALL;
    }
  });

  it('gives a page five contracts at most, and only insider purchases and results that are still new', async () => {
    const days = ['2026-12-10', '2026-12-01', '2026-11-20', '2026-11-10', '2026-10-20', '2026-10-01', '2026-03-02'];
    const trade = (date: string) => ({ side: 'buy' as const, date, shares: 100, priceUsd: 15 });
    const full = withStored({
      awards: days.map((day) => award('NFGR', 'Example Agency', day)),
      insiders: [{ symbol: 'NFGR', readAt: '2026-12-18T21:10:00Z', trades: [trade('2026-12-05'), trade('2026-11-01')] }],
    });
    const rows = await newRowsOf(full, 'NFGR');
    expect(rows.filter((row) => row.kind === 'contract').map((row) => row.day)).toEqual(days.slice(0, 5));
    expect(rows.filter((row) => row.kind === 'insider').map((row) => row.day)).toEqual(['2026-12-05']);
    expect(rows.filter((row) => row.kind === 'results').map((row) => row.day)).toEqual(['2026-08-20']);
    const later = await newRowsOf({ ...full, now: { utc: '2027-02-19T01:00:00Z' } }, 'NFGR');
    expect(later.some((row) => row.kind === 'results')).toBe(false);
  });

  it('stops when the provider refuses, and marks an empty answer as missed', async () => {
    const refusing = async () => new Response('{}', { status: 429 });
    expect((await ask(question('q4', 'What does the scan show?'), refusing, free)).asked).toEqual({ outcome: 'stop', why: 'the provider answered 429' });
    expect((await ask(question('q4', 'What does the scan show?'), says(''), free)).asked).toMatchObject({ outcome: 'none', text: '' });
  });
});

describe.skipIf(LIVE)('what the blind run may reach', () => {
  const free1 = 'https://api.cloudflare.com/client/v4/accounts/made-up/ai/v1/chat/completions';
  const body = JSON.stringify({ model: MODEL });

  it('lets one free model through, and counts the call before it is sent', async () => {
    const order: string[] = [];
    const fence = fenced(async () => { order.push('sent'); return new Response('{}'); }, MODEL, { callsLeft: () => 1, onCall: () => order.push('counted') });
    await fence.fetch(free1, { method: 'POST', body });
    expect(order).toEqual(['counted', 'sent']);
    expect(fence.calls).toEqual(['ok']);
  });

  it.each([
    ['the live app', 'https://lyra.vivacityai.com.au/api/ai/chat', body],
    ['a paid provider', 'https://api.openai.com/v1/responses', body],
    ['another model', free1, JSON.stringify({ model: 'another' })],
    ['another part of Cloudflare', 'https://api.cloudflare.com/client/v4/accounts/made-up/storage', body],
  ])('refuses %s', async (_name, url, sent) => {
    const send = vi.fn(says(''));
    const fence = fenced(send, MODEL, free);
    await expect(fence.fetch(url, { method: 'POST', body: sent })).rejects.toThrow('does not reach');
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses a call past the limit', async () => {
    await expect(fenced(says(''), MODEL, { callsLeft: () => 0, onCall: () => {} }).fetch(free1, { method: 'POST', body })).rejects.toThrow('no calls left');
  });

  it('takes two keys from a settings file and no other', () => {
    expect(freeKeys('OPENAI_API_KEY=a\nCLOUDFLARE_AI_TOKEN="b"\nSUPABASE_SERVICE_ROLE_KEY=c\nexport CLOUDFLARE_ACCOUNT_ID=d\n')).toEqual({ CLOUDFLARE_AI_TOKEN: 'b', CLOUDFLARE_ACCOUNT_ID: 'd' });
  });

  it('puts an answer in the reader\'s order: all its words, then what waits for a tap', () => {
    expect(readerText({ ok: true, text: 'short', said: 'whole', note: ['a note'], action: { type: 'log_trade', symbol: 'NFGR', side: 'buy', typedShares: 5, typedPrice: 10 } }))
      .toBe('whole\n\na note\n\n[A card waits for the reader to confirm: log trade, buy NFGR, 5 shares, at 10 each. Nothing is saved until they do.]');
  });
});

describe.skipIf(LIVE)('the record of a blind run', () => {
  const folder = mkdtempSync(join(tmpdir(), 'blind-run-'));
  let made = 0;
  const fresh = () => join(folder, `ledger-${made++}.jsonl`);
  afterAll(() => rmSync(folder, { recursive: true, force: true }));
  // Monday 28 December 2026, 9:40am in Sydney.
  const monday = new Date('2026-12-27T22:40:00Z');
  const questions = ['a', 'b', 'c'].map((id) => question(id, `about ${id}`));
  const answered = async (asked: BlindQuestion): Promise<Asked> => ({ outcome: 'answer', text: `answer ${asked.id}`, reply: {} });
  const run = (ledger: string, more: Partial<Parameters<typeof carryOn>[0]> = {}) =>
    carryOn({ ledger, calls: join(folder, 'no-calls.jsonl'), questions, limits: { questions: 2, calls: 60 }, now: () => monday, ask: answered, say: () => {}, ...more });

  it('saves each answer as it goes, stops at the day\'s number, and carries on the next day', async () => {
    const ledger = fresh();
    expect(await run(ledger)).toBe("Today's 2 questions are done.");
    expect(await run(ledger)).toBe("Today's 2 questions are done.");
    expect(nextQuestion(readLedger(ledger), ['a', 'b', 'c'])).toEqual({ run: 1, id: 'c' });
    await run(ledger, { now: () => new Date(monday.getTime() + 86_400_000) });
    expect(readLedger(ledger).map((line) => (line.kind === 'answer' ? `${line.run}${line.id}` : line.kind))).toEqual(['1a', '1b', '1c', '2a']);
  });

  it('asks a question again after a stop, and ends when all three runs are whole', async () => {
    const ledger = fresh();
    expect(await run(ledger, { ask: async () => ({ outcome: 'stop', why: 'the provider answered 429' }) })).toContain('will be asked again');
    expect(await run(ledger, { limits: { questions: 50, calls: 60 } })).toBe('All three runs are whole.');
    expect(readLedger(ledger).filter((line) => line.kind === 'answer')).toHaveLength(9);
  });

  it('stops before the day\'s calls run out, counting calls that never came back', () => {
    const lines = Array.from({ length: 59 }, () => ({ kind: 'call' as const, at: monday.toISOString() }));
    expect(usedOn(lines, monday)).toEqual({ questions: 0, calls: 59 });
    expect(whyStop(lines, monday, { questions: 50, calls: 60 })).toContain('60 calls');
    expect(whyStop(lines.slice(1), monday, { questions: 50, calls: 60 })).toBeNull();
  });

  it('takes no more than 60 calls a day, and a new folder of answers does not start the count again', async () => {
    expect(limitsFrom({ questions: '50', calls: '60' })).toEqual({ questions: 50, calls: 60 });
    for (const calls of ['61', '75', '0', 'many']) expect(() => limitsFrom({ questions: '50', calls })).toThrow('from 1 to 60');
    const calls = fresh();
    for (let i = 0; i < 59; i++) addLine(calls, { kind: 'call', at: monday.toISOString() });
    const asked = vi.fn(answered);
    expect(await run(fresh(), { calls, ask: asked })).toContain('60 calls');
    expect(asked).not.toHaveBeenCalled();
  });

  it('never repeats a line of a private file it cannot read', () => {
    const path = join(folder, 'questions.json');
    writeFileSync(path, '[{"id":"a","question":"a private question" oops');
    expect(() => readPrivate(path)).toThrow(/^questions\.json is missing or is not valid JSON\.$/);
  });

  it('loses only the line that was cut short', () => {
    const ledger = fresh();
    addLine(ledger, { kind: 'call', at: monday.toISOString() });
    writeFileSync(ledger, `${readFileSync(ledger, 'utf8')}{"kind":"answer","at":"2026-`);
    addLine(ledger, { kind: 'call', at: monday.toISOString() });
    expect(readLedger(ledger)).toHaveLength(2);
  });

  it.each([['2026-12-27T22:29:00Z', false], ['2026-12-27T22:30:00Z', true], ['2026-12-27T23:49:00Z', true], ['2026-12-27T23:50:00Z', false]])('at %s the window is open: %s', (at, open) => {
    expect(inTheMorningWindow(new Date(at))).toBe(open);
  });
});

describe.runIf(LIVE)('the blind run', () => {
  it('asks until it is told to stop', { timeout: 80 * 60_000 }, async () => {
    const { ASK_BLIND_SET, ASK_BLIND_LEDGER, ASK_BLIND_CALLS_MADE, ASK_BLIND_QUESTIONS, ASK_BLIND_CALLS } = process.env;
    if (!ASK_BLIND_SET || !ASK_BLIND_LEDGER || !ASK_BLIND_CALLS_MADE) throw new Error('start this with lyra-evals/ask-blind-run.mjs');
    mocks.world = readPrivate(join(ASK_BLIND_SET, 'world.json'));
    const limits = limitsFrom({ questions: ASK_BLIND_QUESTIONS ?? '', calls: ASK_BLIND_CALLS ?? '' });
    const ledger = ASK_BLIND_LEDGER;
    const calls = ASK_BLIND_CALLS_MADE;
    const refused = new Set<string>();
    const count = {
      callsLeft: () => limits.calls - usedOn(readLedger(calls), realNow()).calls,
      onCall: () => addLine(calls, { kind: 'call', at: realNow().toISOString() }),
    };
    const why = await carryOn({
      ledger, calls, limits, now: realNow, say: (line) => console.log(line),
      questions: readPrivate(join(ASK_BLIND_SET, 'questions.json')) as BlindQuestion[],
      ask: async (next) => {
        const got = await ask(next, realFetch, count);
        got.refused.forEach((host) => refused.add(host));
        return got.asked;
      },
    });
    console.log(why);
    if (refused.size) console.log(`Turned away: ${[...refused].join(', ')}`);
  });
});
