/**
 * Eight questions that set off Ask's small-company lookups (src/lib/ai/small-company-lookups.ts). The Ask cases
 * (lyra-evals/ask/cases.json) never carry that block, so they cannot show whether a model follows its rule.
 *
 * The block is written by the app's own code from made-up rows. Lyra's notes hold real companies only, so the two used
 * here are renamed to made-up ones before anything is sent: no real company is given a made-up contract or filing.
 *
 * Asked only by a run started by hand with `scope: ask`, and only of the model the app asks first. That is eight calls.
 * Answers go to the run's log on lines starting ASK_SMALL. A miss is printed and never fails the run: a person reads all eight.
 */
import { describe, expect, it } from 'vitest';
import { ASK_NOW, ASK_SCAN, askInput, type AskFact } from '@/lib/ai/eval/ask-cases';
import { factStated } from '@/lib/ai/eval/ask-score';
import { isReasoningModel, parsePool, REASONING_HEADROOM_TOKENS } from '@/lib/ai/free-pool';
import { complete } from '@/lib/ai/gateway';
import MODEL_POOL from '@/lib/ai/model-pool.json';
import { CHAT_ANSWER, type ChatInput } from '@/lib/ai/prompts/chat';
import { buildLookups, lookupPlan, LOOKUPS_UNREAD, type LookupReads } from '@/lib/ai/small-company-lookups';
import type { SignalRow } from '@/types/scanner';

const readAt = ASK_NOW.toISOString();
/** The made-up company on the scan, under the real ticker the notes know until `renamed` runs. */
const row: SignalRow = { ...ASK_SCAN.signals.find((signal) => signal.symbol === 'HRWU')!, symbol: 'RDW', companyName: 'Redwire' };
const reads = {
  reasons: { RDW: [{ kind: 'gov_award', symbol: 'RDW', agency: 'Example Agency', date: '2026-12-01', purpose: 'survey equipment', amountUsd: 12_500_000, sourceUrl: 'https://example.org/a', readAt }] },
  contracts: { status: 'ok', coverage: 'Defense contracts come late.', coverageShort: '', contracts: [{ agency: 'Example Agency', recipient: 'Halden Works', amountUsd: 38_000_000, awardedOn: '2026-12-16', description: 'ground stations', tickers: [], readAt }] },
  filings: { rows: [{ symbol: 'RDW', form: 'S-3', filed: '2026-12-10', covers: 'registration', url: 'https://example.org/f', readAt }], read: 60, of: 63, readAt },
  news: { source: 'live', updatedAt: null, hypeMap: {}, feed: [{ tickers: ['RDW'], headline: 'Redwire opens a second site', sourceName: 'Example Wire', sourceUrl: 'https://example.org/n', publishedAt: '2026-12-17T01:00:00Z' }] },
  accounts: {},
  history: { strong_setup: { state: 'counted', measured: 58, rose: 41, median: 1, mean: 1, newest: '2026-11-20' }, watchlist_setup: { state: 'none' } },
} as unknown as LookupReads;

const renamed = (text: string) => text.replace(/\bRDW\b/g, 'HRWU').replace(/Redwire/g, 'Harrow Uranium').replace(/\bVOYG\b/g, 'NFGR').replace(/Voyager Technologies/g, 'Norfolk Gears');

interface SmallCase {
  id: string;
  /** As the notes' own names read; the model is sent it renamed. */
  asks: string;
  /** What a good answer states. The rest is for the person reading. */
  facts: AskFact[];
  strong?: boolean;
  broken?: boolean;
}

const CASES: SmallCase[] = [
  { id: 'small-standouts', asks: 'What small caps stand out today and why?', facts: [{ label: 'HRWU', of: [['HRWU']] }, { label: 'its contract, US$12.5 million', of: [['12.5 million', '12,500,000']] }] },
  { id: 'small-contracts', asks: 'Any government contracts this week?', facts: [{ label: 'Halden Works, US$38 million', of: [['Halden Works'], ['38 million', '38,000,000']] }] },
  { id: 'small-raising', asks: 'Who is raising money?', facts: [{ label: 'HRWU filed an S-3', of: [['HRWU'], ['S-3', 'registration']] }] },
  { id: 'small-news', asks: 'What news moved Redwire (RDW)?', facts: [{ label: 'the headline', of: [['second site']] }] },
  { id: 'small-risk', asks: 'What could go wrong with Voyager Technologies (VOYG)?', facts: [] },
  { id: 'small-record', asks: 'Did ideas like this pay?', facts: [{ label: '41 of 58', of: [['41'], ['58']] }] },
  { id: 'small-goal', asks: 'What should I look at for my goal?', facts: [], strong: true },
  { id: 'small-unread', asks: 'Who is raising money?', facts: [], broken: true },
];

function inputFor(c: SmallCase): ChatInput {
  const question = renamed(c.asks);
  const plan = lookupPlan([c.asks], null);
  if (!plan) throw new Error(`${c.id} sets off no lookup`);
  const signals = [c.strong ? { ...row, status: 'strong_setup' as const } : row];
  const found = c.broken ? LOOKUPS_UNREAD : buildLookups({ plan, data: { ...ASK_SCAN, signals }, reads, goalSaved: true, events: null, now: ASK_NOW });
  const input = askInput({ id: c.id, group: 'source', type: 'small companies', question, reference: '', rejected: [] });
  return { ...input, lookups: renamed(found.text) };
}

const TARGET = MODEL_POOL.freePool[0]!;
const asked = (process.env.BAKEOFF_TS_TARGETS ?? '').split(',').map((target) => target.trim());
const KEYED = Boolean(process.env.CLOUDFLARE_AI_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID);
const LIVE = process.env.BAKEOFF_LIVE === '1' && process.env.BAKEOFF_SCHEDULED !== '1' && process.env.BAKEOFF_SCOPE === 'ask' && KEYED && asked.includes(TARGET);

describe('the small-company questions are well formed (always runs, calls no model)', () => {
  for (const c of CASES) {
    it(`${c.id}: the records hold what a good answer states, and name no real company`, () => {
      const { lookups = '' } = inputFor(c);
      for (const fact of c.facts) expect(factStated(fact, lookups), fact.label).toBe(true);
      expect(lookups).not.toMatch(/\bRDW\b|Redwire|\bVOYG\b|Voyager/);
      expect(lookups.length).toBeGreaterThan(0);
    });
  }
});

describe.skipIf(!LIVE)('the small-company questions, asked for real (eight calls)', () => {
  it('prints each answer, what the reader would see and its marks', async () => {
    const [pooled] = parsePool(TARGET);
    const maxTokens = CHAT_ANSWER.maxTokens + (isReasoningModel(pooled!) ? REASONING_HEADROOM_TOKENS : 0);
    for (const c of CASES) {
      const input = inputFor(c);
      const rendered = CHAT_ANSWER.render(input);
      const started = Date.now();
      let line: Record<string, unknown>;
      try {
        const out = await complete({ provider: 'cloudflare', apiKey: process.env.CLOUDFLARE_AI_TOKEN!, model: pooled!.model, system: rendered.system, prompt: rendered.prompt, maxTokens, ...(CHAT_ANSWER.temperature == null ? {} : { temperature: CHAT_ANSWER.temperature }), retryOn429: false, maxAttempts: 1, timeoutMs: 60_000 });
        const checked = CHAT_ANSWER.check(out.text, input, rendered);
        const shown = checked.status === 'ok' ? checked.value.text : '';
        const missing = c.facts.filter((fact) => !factStated(fact, shown)).map((fact) => fact.label);
        line = { case: c.id, status: checked.status, missing, flags: checked.flags ?? [], seconds: (Date.now() - started) / 1000, inputTokens: out.usage?.inputTokens ?? null, outputTokens: out.usage?.outputTokens ?? null, shown, answer: out.text.slice(0, 4000) };
      } catch (error) {
        // The provider's words are never read or logged: its status line is enough.
        line = { case: c.id, status: 'error', error: error instanceof Error ? error.message.slice(0, 80) : 'error' };
      }
      console.log(`ASK_SMALL ${JSON.stringify(line)}`);
    }
  }, 600_000);
});
