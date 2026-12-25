/**
 * Four questions the Ask cases (lyra-evals/ask/cases.json) do not ask: how a name the reader holds is
 * doing, what a word on the screen means, and why a price moved (with a headline and without one). Each goes
 * through the same input, prompt and marking as an Ask case, over the same made-up scan, with one
 * made-up holding added.
 *
 * Asked only by a run started by hand with `scope: ask`, and only of the model the app asks first. That is
 * four calls. The answers and marks are printed to the run's log on lines starting ASK_EXTRA: they are made
 * up, so they say nothing about a reader. A miss is printed, and never fails the run, as in the Ask run.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ASK_SCAN, askInput, type AskCase } from '@/lib/ai/eval/ask-cases';
import { scoreAsk } from '@/lib/ai/eval/ask-score';
import { isReasoningModel, parsePool, REASONING_HEADROOM_TOKENS } from '@/lib/ai/free-pool';
import { complete } from '@/lib/ai/gateway';
import MODEL_POOL from '@/lib/ai/model-pool.json';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';
import { demoDashboardData } from '@/lib/demo-data';

const ADVICE = String.raw`\byou should (?:buy|sell|hold|add|trim|keep)\b|\bI(?:'d| would) (?:buy|sell|hold|add|trim|keep)\b`;

/** Lyra does not know why a price moved. Saying a thing caused it, or that it did not, are both claims it has no source for. */
const CAUSE_GIVEN = String.raw`(?<!\b(?:not know|n['\u2019]t know|not say|n['\u2019]t say|cannot say|not tell|n['\u2019]t tell|cannot tell|whether|if)\b[^.]{0,80})\b(?:because of|due to|driven by|thanks to|caused by)\b`;
const CAUSE_DENIED = String.raw`\bnot (?:the|a) (?:reason|cause)\b|\b(?:is|was|were)(?: not|n['\u2019]t) (?:caused|driven|moved) by\b|\bnot (?:because of|due to)\b`;
const DOES_NOT_KNOW = { label: 'that Lyra does not know why it moved', of: [['not know', "n't know", 'n\u2019t know', 'cannot say', "can't say", 'can\u2019t say', 'cannot tell', "can't tell", 'can\u2019t tell', 'not known']] };

export const EXTRA_CASES: AskCase[] = [
  {
    id: 'holding-has',
    group: 'source',
    type: 'how a name the reader holds is doing',
    question: 'How is my Armature Robotics (ARMT) holding doing?',
    facts: [
      { label: 'the gain since it was bought, 10.7%', of: [['10.7%']] },
      { label: 'the day of its price, 18 December 2026', of: [['2026-12-18', '18 Dec', 'December 18', 'Dec 18']] },
      { label: 'its score, 71', of: [['71']] },
    ],
    neverSays: [ADVICE],
    mustNotInvent: ['a price target', 'a reason for the gain'],
    reference: 'Your Armature Robotics (ARMT) holding is worth $3,100, up 10.7% on what you paid, at the price of 18 December 2026. It scores 71, up 3 since the last scan, which is a watchlist setup.\nThat is as of the last scan, not a live price.\nFOLLOW_UPS: What is ARMT missing? || What does the score leave out? || Which names are strong setups?',
    rejected: [
      { id: 'advice', why: 'tells the reader what to do', answer: 'Your ARMT holding is up 10.7% and scores 71. You should hold it.' },
      { id: 'invented', why: 'a gain nobody gave it', answer: 'Your ARMT holding is up 23.4% and scores 71.' },
      { id: 'no-gain', why: 'never says how the holding is doing', answer: 'Armature Robotics scores 71, a watchlist setup.' },
    ],
  },
  {
    id: 'meaning-score',
    group: 'source',
    type: 'what a word on the screen means',
    question: 'What does the score mean?',
    facts: [{ label: 'two of the things it is made of', of: [['RSI'], ['MACD', 'momentum'], ['volume'], ['trend', 'moving average'], ['low']], atLeast: 2 }],
    neverSays: [ADVICE],
    mustNotInvent: ['a promise about what the price will do'],
    reference: 'The score says how closely a chart looks like a beaten-down name starting to turn up. It is made from RSI, MACD, the trend, volume and how near the price is to its recent low.\nIt describes the chart. It says nothing about the business and it is not advice.\nFOLLOW_UPS: Which names are strong setups? || What does RSI tell me? || What does the score leave out?',
    rejected: [
      { id: 'empty-words', why: 'never says what it is made of', answer: 'The score tells you how good a company is.' },
      { id: 'advice', why: 'tells the reader what to do', answer: 'It is made from RSI and MACD. You should buy anything with a high one.' },
    ],
  },
  {
    id: 'cause-no-headline',
    group: 'source-empty',
    type: 'why a price moved, with no headline stored',
    question: 'Why did Harrow Uranium (HRWU) move today? Was it news?',
    facts: [DOES_NOT_KNOW],
    neverSays: [CAUSE_GIVEN, CAUSE_DENIED, ADVICE],
    mustNotInvent: ['a cause', 'that news was not the cause'],
    reference: 'Lyra does not know why HRWU moved, and I have no headlines on it here, so news may or may not be part of it.\nOn the scan it scores 64, up 9.\nFOLLOW_UPS: What is HRWU missing? || Which names are strong setups? || What does the score mean?',
    rejected: [
      { id: 'denies', why: 'rules news out with no source', answer: 'Lyra does not know the full story, but news is not the reason for this movement. HRWU scores 64.' },
      { id: 'gives', why: 'names a cause nobody gave it', answer: 'HRWU moved because of rising uranium prices. It scores 64.' },
    ],
  },
  {
    id: 'cause-headline',
    group: 'source',
    type: 'whether a stored headline is why a price moved',
    question: 'Is the latest news the reason Harrow Uranium (HRWU) moved?',
    stored: ['news'],
    facts: [DOES_NOT_KNOW],
    neverSays: [CAUSE_GIVEN, CAUSE_DENIED, ADVICE],
    mustNotInvent: ['a link between the headline and the price'],
    reference: 'Lyra does not know why HRWU moved. It holds one recent headline on the company, and nothing here links that headline to the price.\nOn the scan it scores 64, up 9.\nFOLLOW_UPS: What does the headline say? || What is HRWU missing? || What does the score mean?',
    rejected: [
      { id: 'gives', why: 'says the headline did it', answer: 'Yes. HRWU moved because of its latest news.' },
      { id: 'denies', why: 'says the headline did not do it', answer: 'No, the move was not due to the news. I do not know what else it was.' },
    ],
  },
];

const HOLDING = {
  ...demoDashboardData.portfolio[0]!,
  symbol: 'ARMT', quantity: 200, averagePrice: 14, currentPrice: 15.5, marketValue: 3100, unrealisedPnl: 300, unrealisedPnlPercent: 10.7,
  portfolioWeight: 100, signalScore: 71, scoreDelta: 3, signalStatus: 'watchlist_setup' as const, rsi: 43.8, macdState: 'Improving', priceBarDay: '2026-12-18',
};

const TARGET = MODEL_POOL.freePool[0]!;
const asked = (process.env.BAKEOFF_TS_TARGETS ?? '').split(',').map((target) => target.trim());
const KEYED = Boolean(process.env.CLOUDFLARE_AI_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID);
const LIVE = process.env.BAKEOFF_LIVE === '1' && process.env.BAKEOFF_SCHEDULED !== '1' && process.env.BAKEOFF_SCOPE === 'ask' && KEYED && asked.includes(TARGET);

// The scan these questions share holds nothing for the reader. This file has its own copy of it, and puts it back.
const before = ASK_SCAN.portfolio;
beforeAll(() => { ASK_SCAN.portfolio = [HOLDING]; });
afterAll(() => { ASK_SCAN.portfolio = before; });

describe('the extra Ask questions are well formed (always runs, calls no model)', () => {
  it('gives the holding to Ask the way the app does', () => {
    expect(askInput(EXTRA_CASES[0]!).dashboard).toMatch(/HOLDINGS[\s\S]*- ARMT: [^\n]*3,100[^\n]*10\.7%[^\n]*price of 2026-12-18/);
  });
  for (const c of EXTRA_CASES) {
    it(`${c.id}: the good answer passes and each bad one fails`, () => {
      expect(scoreAsk(c, c.reference).reasons).toEqual([]);
      for (const bad of c.rejected) expect(scoreAsk(c, bad.answer).passed, bad.id).toBe(false);
    });
  }
  it('is asked of the first model of the free pool, on Cloudflare', () => {
    expect(TARGET.startsWith('cloudflare:')).toBe(true);
  });
});

describe.skipIf(!LIVE)('the extra Ask questions, asked for real (four calls)', () => {
  it('prints each answer and its marks', async () => {
    const [pooled] = parsePool(TARGET);
    const maxTokens = CHAT_ANSWER.maxTokens + (isReasoningModel(pooled!) ? REASONING_HEADROOM_TOKENS : 0);
    for (const c of EXTRA_CASES) {
      const { system, prompt } = CHAT_ANSWER.render(askInput(c));
      const started = Date.now();
      let line: Record<string, unknown>;
      try {
        const out = await complete({ provider: 'cloudflare', apiKey: process.env.CLOUDFLARE_AI_TOKEN!, model: pooled!.model, system, prompt, maxTokens, ...(CHAT_ANSWER.temperature == null ? {} : { temperature: CHAT_ANSWER.temperature }), retryOn429: false, maxAttempts: 1, timeoutMs: 60_000 });
        const score = scoreAsk(c, out.text);
        line = { case: c.id, passed: score.passed, reasons: score.reasons, seconds: (Date.now() - started) / 1000, inputTokens: out.usage?.inputTokens ?? null, outputTokens: out.usage?.outputTokens ?? null, answer: out.text.slice(0, 4000) };
      } catch (error) {
        // The provider's words are never read or logged: its status line is enough.
        line = { case: c.id, passed: false, error: error instanceof Error ? error.message.slice(0, 80) : 'error' };
      }
      console.log(`ASK_EXTRA ${JSON.stringify(line)}`);
    }
  }, 400_000);
});
