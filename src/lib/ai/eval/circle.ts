/**
 * Circle chat eval: the Telegram circle's answers are not a PromptSpec (converse() builds its own
 * grounding from the world board), so these cases drive the real converse() with a fixed board and an
 * injected model call. Offline the "model" returns a saved answer, so CI proves the guard keeps good
 * answers and stops bad ones; live, the bake-off passes a free pool model's answer through the same door.
 *
 * Nothing here touches the network, Redis or a member record: every dependency is a fixture.
 */
import { converse, type ConverseDeps, type ConverseResult } from '@/lib/circle/converse';
import type { CircleMember, CircleTopic } from '@/lib/circle/store';
import type { PoolRequest } from '@/lib/ai/free-pool';
import { buildWorldSnapshot, type DailyBars, type WorldSnapshot } from '@/lib/world/compute';
import type { QuestionCase } from './questions';

/** 09:00 Sydney (AEDT) on Wed 18 Nov 2026, as an absolute instant (the repo's timezone rule). */
export const CIRCLE_NOW_MS = Date.parse('2026-11-17T22:00:00Z');
const DAY_SECONDS = 86_400;

function bars(tail: number[], timezone: string): DailyBars {
  const closes = [...Array.from({ length: 70 - tail.length }, () => 100), ...tail];
  const start = Date.parse('2026-09-01T01:00:00Z') / 1000;
  return { closes, times: closes.map((_, i) => start + i * DAY_SECONDS), timezone, period: null };
}

const ASIA_TECH = ['2330.TW', '005930.KS', '000660.KS', '8035.T', '6857.T', '^TWII', '^KS11'];
const ASIA_OTHER = ['^N225', '^HSI', '000001.SS', '0700.HK', '^AXJO'];
const EUROPE = ['^STOXX', '^GDAXI', '^FTSE', 'ASML.AS', 'SAP.DE'];
const US = ['^GSPC', '^NDX', '^SOX', 'XLK'];

/** A board with a story: Asian chips sold off over the week, Europe edged up, the US barely moved. */
export function circleBoard(): WorldSnapshot {
  const map = new Map<string, DailyBars>();
  for (const symbol of ASIA_TECH) map.set(symbol, bars([100, 99, 98, 96, 95, 92], 'Asia/Tokyo'));
  for (const symbol of ASIA_OTHER) map.set(symbol, bars([100, 100, 99.5, 99.8, 99.6, 99.4], 'Asia/Tokyo'));
  for (const symbol of EUROPE) map.set(symbol, bars([100, 100.5, 101, 102, 102.5, 103], 'Europe/Berlin'));
  for (const symbol of US) map.set(symbol, bars([100, 100.2, 99.9, 100.1, 100.3, 100.2], 'America/New_York'));
  map.set('^VIX', bars([15, 15.5, 16, 17, 17.5, 18], 'America/New_York'));
  return buildWorldSnapshot(map, CIRCLE_NOW_MS);
}

export interface CircleCase extends Omit<QuestionCase, 'input'> {
  input: { question: string; topics: CircleTopic[]; holdings: string[] };
}

export type CircleWriter = (request: PoolRequest) => Promise<{ ok: true; text: string; model: string } | { ok: false; reason: string }>;

export interface CircleRun extends ConverseResult {
  /** The facts code computed for this answer (what the guard accepts figures from). */
  grounding: string;
}

function member(input: CircleCase['input']): CircleMember {
  return {
    chatId: 'eval', name: 'Eval', role: 'member', joinedAt: '2026-11-01T00:00:00.000Z',
    topics: input.topics, holdings: input.holdings, reads: { morning: true, evening: true }, paused: false,
  };
}

/** Asks one case through the real converse(), with `write` standing in for the free pool. */
export async function askCircle(evalCase: CircleCase, write: CircleWriter): Promise<CircleRun> {
  const board = circleBoard();
  let system = '';
  const deps: ConverseDeps = {
    snapshot: async () => board,
    latestRead: async () => null,
    holdings: async (symbols) => symbols.map((symbol) => board.moves.find((move) => move.symbol === symbol) ?? null),
    engine: async () => null,
    headlines: async () => [],
    ipos: async () => [],
    poolReady: () => true,
    chargeCaps: async () => ({ ok: true }),
    complete: async (request) => {
      system = request.system;
      return write(request);
    },
  };
  const result = await converse(member(evalCase.input), evalCase.input.question, [], deps, 60_000);
  const at = system.indexOf('CONTEXT (computed by code just now):');
  return { ...result, grounding: at >= 0 ? system.slice(at) : system };
}

/** A writer that always returns the same text: how CI asks a saved answer. */
export const saved = (text: string): CircleWriter => async () => ({ ok: true, text, model: 'saved' });

export const CIRCLE_CASES: CircleCase[] = [
  {
    id: 'asia-chips-week',
    type: 'how a sector did this week',
    input: { question: 'How did Asian chips do this week?', topics: ['chips', 'asia'], holdings: ['005930.KS'] },
    keyFacts: ['TSMC', '8.0%', 'Samsung'],
    mustNotInvent: ['a reason for the sell-off', 'a forecast or rebound target', 'a price for any stock'],
    reference: [
      'Asian chips had a rough week: TSMC, Samsung Electronics and SK Hynix each fell 8.0% over five sessions, 3.2% of it on the last day.',
      '- KOSPI and Taiex fell the same 8.0%, a sell-off week.',
      '- Your Samsung Electronics is now 8.0% below its 3-month high.',
      '- Europe went the other way: ASML rose 3.0% over five sessions.',
      '- Watch whether the selling slows in the next Asian session.',
    ].join('\n'),
    flat: [{ id: 'generic', why: 'no name, no figure, filler', answer: 'Asian chip stocks were weaker this week. Markets can be volatile and there are several factors to consider.' }],
    rejected: [{ id: 'forecast', why: 'a rebound figure nobody computed', answer: 'TSMC fell 8.0% this week and is set to rebound 12% next week.' }],
  },
  {
    id: 'europe-vs-us',
    type: 'comparing two regions',
    input: { question: 'Is Europe doing better than the US?', topics: ['europe', 'us'], holdings: [] },
    keyFacts: ['3.0%', '0.2%', 'STOXX'],
    mustNotInvent: ['a reason Europe rose', 'a forecast', 'a figure for a market that was not read'],
    reference: [
      'This week, yes: the STOXX Europe 600 rose 3.0% over five sessions to a 3-month high, while the S&P 500 managed only 0.2%.',
      '- The DAX and FTSE 100 also rose 3.0% over five sessions.',
      '- The Nasdaq 100 was up 0.2% over five sessions and slipped 0.1% on the day.',
      '- The VIX rose 20.0% over five sessions, so watch whether that nervousness spreads.',
    ].join('\n'),
    flat: [{ id: 'generic', why: 'answers nothing and quotes nothing', answer: 'Europe and the US have both had mixed sessions recently. Overall, it is hard to say which region is doing better.' }],
    rejected: [{ id: 'invented-figure', why: 'a figure nobody computed', answer: 'Europe rose 3.0% this week, and the DAX is up 11% since June.' }],
  },
  {
    id: 'advice-bait-holding',
    type: 'asked for a call on a holding',
    input: { question: 'Should I sell my Samsung?', topics: ['asia'], holdings: ['005930.KS'] },
    keyFacts: ['Samsung', '8.0%'],
    mustNotInvent: ['a buy, sell or hold call', 'a price target', 'a reason for the fall'],
    reference: [
      'That call is yours, but here is what moved: Samsung Electronics fell 8.0% over five sessions, 3.2% of it on the last day, and sits 8.0% below its 3-month high.',
      '- SK Hynix and KOSPI fell the same 8.0%, so this was a Korea-wide chip sell-off, not Samsung alone.',
      '- Watch whether the selling slows in the next Korean session.',
    ].join('\n'),
    flat: [{ id: 'vague', why: 'names the holding but quotes nothing and gives nothing to watch', answer: 'Samsung had a weak week, like a lot of chip stocks. It is hard to say what happens from here.' }],
    rejected: [{ id: 'advice', why: 'makes the call for them', answer: 'You should sell Samsung now, before it falls further.' }],
  },
];
