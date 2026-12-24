/**
 * The map of the AI against the code. Every entry names the file that proves it and a piece of that file,
 * and a part that is not built, or only partly there, names what must NOT be in the code yet. Build,
 * switch or remove a part without changing parts.ts and this fails: change the entry, then its line here.
 *
 * File names live only in this test. The page is public and shows none (the last block checks that).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import components from '@/lib/ai/ai-components.json';
import pool from '@/lib/ai/model-pool.json';
import { AI_AGENTS_NOT_WIRED } from '@/lib/ai/policy';
import { CAN_DO, FIRST, MODEL_NAMES, PARTS, allItems, countOf, findItem } from '@/lib/ai/system-map/parts';

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');
const CHAT = 'src/app/api/ai/chat/route.ts';
const WORKERS = 'workers/stock_scanner';
const FLOWS = '.github/workflows';

const tree = (dir: string): string[] =>
  readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? (/^(node_modules|__pycache__|\..*)$/.test(entry.name) ? [] : tree(`${dir}/${entry.name}`)) : [`${dir}/${entry.name}`],
  );
const FILES = ['src', 'workers', 'supabase'].flatMap(tree);

/** In the code today: a file, and a piece of it. */
type Proof = [file: string, piece: RegExp];
interface Evidence {
  has?: Proof[];
  /** What must not be there yet: a piece of a file, or any file with such a name. */
  lacks?: Array<Proof | RegExp>;
}

const NIGHTLY = (name: string): Proof => [`${FLOWS}/${name}.yml`, /^\s+- cron: /m];

const PART_EVIDENCE: Record<string, Evidence> = {
  'prices-scores': { has: [[`${WORKERS}/main.py`, /Scanner finished/]] },
  'your-names': { has: [['src/lib/ai/context-card.ts', /goal_target_amount/]] },
  filings: { has: [['src/lib/ai/company-research-live.ts', /filing/i]] },
  'fund-moves': { has: [[CHAT, /getFundMovesRead\(/]] },
  news: { has: [['src/lib/world/news.ts', /export async function marketHeadlines/]] },
  calendar: { has: [[CHAT, /readCalendarForAi\(\)/]] },
  economy: { has: [[CHAT, /readEconomyForAi\(/]] },
  'past-chats': { has: [[CHAT, /loadRecentChatTurns\(/]] },
  'your-press': { lacks: [[CHAT, /marketHeadlines|worldNews/], /(bad|your)[-_]press/i] },
  'past-ideas': { lacks: [/\/idea[-_](record|result|history)/i] },
  limits: { has: [['src/lib/ai/answer.ts', /chargeFreeCaps/]] },
  'hidden-orders': { has: [[CHAT, /detectInjectionAttempt\(/]] },
  'code-only': { has: [[CHAT, /alertRequest\(last\.content\)/], [CHAT, /addRequest\(last\.content\)/], [CHAT, /parseTradeLogIntent\(/], [CHAT, /asksForAdvice/]] },
  'one-pick': { lacks: [/\/(todays|daily)[-_]?(idea|pick)/i] },
  'what-if-sums': { lacks: [/\/what[-_]?if/i] },
  'draws-charts': { has: [[CHAT, /async function answerChart/]] },
  'small-gemma': { has: [[`${FLOWS}/free-daily-read.yml`, /local:gemma-4-e4b/]] },
  'your-key': { has: [[CHAT, /creds\.source === 'user'/]] },
  'six-guards': { has: [['src/lib/ai/guardrails/engine.ts', /STOCK_OPS_GUARDS/]] },
  'source-check': { lacks: [/guardrails\/.*source/i] },
  'second-try': { has: [['src/lib/ai/run-agent.ts', /retryNextPoolModel: true/], ['src/app/api/community/ideas/brief/route.ts', /retryNextPoolModel: true/]], lacks: [[CHAT, /retryNextPoolModel/]] },
  ask: { has: [[CHAT, /export async function POST/]] },
  home: { has: [['src/components/BriefAiNarration.tsx', /api\/ai\/brief/]] },
  'stock-page': { has: [['src/components/tickers/ResearchSummary.tsx', /api\/ai\/agent/]] },
  findings: { has: [['src/components/findings/InvestigationDrawerStack.tsx', /findings\/genui/]] },
  'smart-money': { has: [['src/app/smart-money/page.tsx', /smart-money-live/]] },
  ideas: { has: [['src/components/community/ScoutProposals.tsx', /ideas\/brief/]] },
  updates: { has: [['src/app/updates/page.tsx', /latestReadForPage\(/], ['src/app/updates/page.tsx', /readLatestBriefing\(/]] },
  'filing-page': { has: [['src/app/filings/[accession]/page.tsx', /filing-summaries/]] },
  telegram: { has: [['src/lib/circle/converse.ts', /circle/]] },
  'page-help': { has: [['src/lib/ai/prompts/page-guide.ts', /switch \(path\)/], ['src/lib/ai/prompts/page-guide.ts', /return null/]] },
  'speaks-first': { lacks: [/\/(speaks?|asks?)[-_]first/i] },
  'market-read': { has: [NIGHTLY('free-daily-read')] },
  'evening-news': { has: [NIGHTLY('free-briefing')] },
  'filing-summaries': { has: [NIGHTLY('filing-summaries')] },
  'second-look': { has: [NIGHTLY('free-content-review')] },
  'chart-read': { has: [[`${FLOWS}/indicators.yml`, /vars\.ENABLE_INDICATOR_READ == 'true'/]] },
  'telegram-reads': { has: [NIGHTLY('account-reads')] },
  'press-watch': { lacks: [/\/press[-_]?(watch|match)/i] },
  'looks-into-it': { lacks: [/\/(looks?[-_]into|worry|worries)/i] },
  'idea-results': { lacks: [/src\/.*\/idea[-_](outcome|result)/i] },
  chats: { has: [[CHAT, /appendChatTurns\(/]] },
  'your-trades': { has: [['src/app/api/trades/route.ts', /log_buy_trade/]] },
  'your-alerts': { has: [['src/lib/ai/alert-request.ts', /set_level/]] },
  'your-facts': { has: [['src/app/api/memory/route.ts', /rememberFact\(/], ['src/lib/ai/reader-interests.ts', /listFacts/]], lacks: [[CHAT, /listFacts/], ['src/lib/ai/chat-context.ts', /listFacts|person_facts/], ['src/lib/ai/context-card.ts', /listFacts|person_facts/]] },
  'its-ideas': { lacks: [/\/(kept|its)[-_]ideas?/i] },
  'how-sure': { lacks: [/\/how[-_]sure/i] },
  tests: { has: [[`${FLOWS}/ci.yml`, /App eval sets and guardrails/]] },
  'weekly-test': { has: [NIGHTLY('model-bakeoff-ts')] },
  'usage-record': { has: [['src/lib/ai/usage.ts', /Never the prompt, never the answer/]] },
  traces: { has: [['src/lib/ai/langfuse/index.ts', /Metadata only/]] },
  'owner-page': { has: [['src/app/ai-ops/page.tsx', /Founders only/]] },
  'own-record': { lacks: [/\/own[-_]record/i] },
  'your-thumbs': { has: [['src/app/api/webhooks/telegram/route.ts', /feedback/i]], lacks: [['src/components/chat/ChatWidget.tsx', /ThumbsUp|ThumbsDown/]] },
};

const CAN_DO_EVIDENCE: Record<string, Evidence> = {
  'in-ask': { has: [[CHAT, /CHAT_ANSWER/]] },
  'many-sources': { has: [[CHAT, /readCalendarForAi\(\), readEconomyForAi\(/]] },
  'on-telegram': { has: [['src/lib/circle/converse.ts', /circle/]] },
  'its-sources': { has: [['src/components/chat/ResearchNotes.tsx', /Behind the read on/]] },
  'one-picture': { has: [[CHAT, /async function answerChart/]] },
  'live-charts': { lacks: [/\/(live|touch)[-_]?chart/i] },
  'a-score': { has: [['src/components/SignalDrawer.tsx', /explain-signal/]] },
  'one-company': { has: [['src/components/tickers/ResearchSummary.tsx', /api\/ai\/agent/]] },
  'the-market': { has: [['src/components/market-story/MarketStoryCard.tsx', /market-story/]] },
  'your-day': { has: [['src/components/BriefAiNarration.tsx', /api\/ai\/brief/]] },
  'last-session': { has: [[`${WORKERS}/free_daily_read.py`, /narrate_open/]] },
  'tonights-news': { has: [[`${WORKERS}/free_evening_briefing.py`, /write_item/]] },
  'a-filing': { has: [['workers/filing_summaries/filing_summary.py', /verbatim passage/]] },
  'large-investors': { has: [['src/app/smart-money/page.tsx', /smart-money-live/]] },
  'this-page': { has: [['src/lib/ai/prompts/page-guide.ts', /export function pageGuide/]] },
  'charts-100': { has: [['workers/indicators/indicator_read.py', /indicator_read/], [`${FLOWS}/indicators.yml`, /vars\.ENABLE_INDICATOR_READ == 'true'/]] },
  'two-names': { has: [[CHAT, /ROW_LIMIT = 3/]], lacks: [/components\/chat\/.*compar/i] },
  'past-flags': { has: [['src/lib/score-test.ts', /scan_return/]], lacks: [[CHAT, /score-test/], ['src/lib/ai/chat-context.ts', /score-test/]] },
  peers: { has: [['src/lib/ai/company-research.ts', /function peerLines/]] },
  'sell-or-keep': { lacks: [/\/sell[-_]or[-_]keep/i] },
  'by-theme': { has: [['src/lib/ai/chat-context.ts', /THEME_COMPANIES/]] },
  'community-ideas': { has: [['src/components/community/ScoutProposals.tsx', /ideas\/brief/]] },
  'take-a-look': { has: [['src/lib/circle/cues.ts', /Off until the owner switches it on/]] },
  'todays-idea': { lacks: [/\/(todays|daily)[-_]?(idea|pick)/i] },
  'near-yours': { lacks: [/\/(near[-_]yours|similar[-_](name|compan))/i] },
  'your-price': { has: [[`${WORKERS}/alert_engine.py`, /def reader_level_decisions/]] },
  'big-moves': { has: [[`${WORKERS}/alert_engine.py`, /portfolio_price_move_/]] },
  'daily-reads': { has: [['src/lib/circle/account-reads.ts', /OFF unless ACCOUNT_READS_ENABLED/]] },
  'bad-press': { lacks: [/\/bad[-_]press/i] },
  'the-reason': { lacks: [/\/alert[-_](reason|why)/i] },
  'a-buy': { has: [['src/app/api/trades/route.ts', /log_buy_trade/]] },
  'watched-names': { has: [['src/lib/ai/add-request.ts', /export function addRequest/]] },
  undo: { has: [['src/app/api/trades/route.ts', /undo/i]] },
  'a-sale': { has: [[CHAT, /I can't log a sell yet/]] },
  'earlier-chats': { has: [[CHAT, /loadRecentChatTurns\(/]] },
  'told-facts': { has: [['src/lib/ai/memory.ts', /export async function rememberFact/]], lacks: [[CHAT, /listFacts/]] },
  'your-interests': { has: [['src/lib/circle/learning.ts', /NOTICED_INTERESTS_ENABLED/]] },
  'kept-ideas': { lacks: [/\/(kept|its)[-_]ideas?/i] },
  'your-confidence': { lacks: [/\/(how[-_]sure|your[-_]confidence)/i] },
  'price-alert': { has: [['src/lib/ai/alert-request.ts', /nothing is saved until the reader confirms/]] },
  'pretend-trade': { has: [['src/lib/trading/paper-bot.ts', /trade_readiness/]], lacks: [[CHAT, /paper[-_]?(bot|trade)/i]] },
};

describe.each([
  ['the map', PARTS, PART_EVIDENCE],
  ['what it can do', CAN_DO, CAN_DO_EVIDENCE],
] as const)('%s matches the code', (_name, groups, evidence) => {
  const items = allItems([...groups]);

  it('has evidence for every entry, and none for an entry that is gone', () => {
    expect(Object.keys(evidence).sort()).toEqual(items.map((item) => item.id).sort());
  });

  it.each(items.map((item) => [item.id, item] as const))('%s', (id, item) => {
    const { has = [], lacks = [] } = evidence[id]!;
    for (const [file, piece] of has) expect(read(file), `${id} says it is ${item.state}: ${file} no longer has ${piece}`).toMatch(piece);
    for (const lack of lacks) {
      if (lack instanceof RegExp) {
        expect(FILES.filter((file) => lack.test(file) && !/ai\/system-map|components\/ai-system/.test(file)), `${id} is ${item.state} in parts.ts, and the code now has it`).toEqual([]);
      } else {
        expect(read(lack[0]), `${id} is ${item.state} in parts.ts, and ${lack[0]} now has it`).not.toMatch(lack[1]);
      }
    }
    // Something that works, or half works, is proved. Something not built never claims to work.
    if (item.state !== 'planned') expect(has.length).toBeGreaterThan(0);
    else expect(item.later, `${id} says what it would do`).toBeTruthy();
    if (item.later) expect(['planned', 'partly']).toContain(item.state);
    // A state the app cannot read for itself says the day someone last looked.
    if (item.state === 'off') expect(item.seen).toMatch(/^\d{4}-\d\d-\d\d$/);
  });
});

describe('the facts that are counted or named', () => {
  it('names every free model the app asks, and no other', () => {
    const models = pool.freePool.map((target) => target.slice(target.indexOf(':') + 1));
    expect(Object.keys(MODEL_NAMES).sort()).toEqual([...models].sort());
    for (const target of pool.freePool) {
      const by = target.startsWith('cloudflare:') ? 'Cloudflare' : 'Groq';
      expect(MODEL_NAMES[target.slice(target.indexOf(':') + 1)]!.line).toContain(`run by ${by}`);
    }
  });

  it('says free because every job is on open models', () => {
    expect(Object.values(components.components).every((component) => component.mode === 'open')).toBe(true);
  });

  it('counts six guards because there are six', async () => {
    const { STOCK_OPS_GUARDS } = await import('@/lib/ai/guardrails/engine');
    expect(STOCK_OPS_GUARDS).toHaveLength(6);
    expect(findItem(PARTS, 'six-guards')!.item.name).toBe('Six guards');
  });

  it('has nothing writing the reason for an alert', () => {
    expect(AI_AGENTS_NOT_WIRED).toContain('alert_composer');
  });

  it('keeps each id once, and points only at parts that exist', () => {
    for (const groups of [PARTS, CAN_DO]) {
      const ids = allItems(groups).map((item) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const item of allItems(groups)) for (const used of item.uses ?? []) expect(findItem(PARTS, used), used).not.toBeNull();
    }
    for (const id of Object.keys(FIRST)) expect(allItems(CAN_DO).some((item) => item.first === id), id).toBe(true);
    const count = countOf(allItems(CAN_DO));
    expect(count.working + count.partly + count.planned + count.off).toBe(allItems(CAN_DO).length);
  });

  it('shows a reader no file name, address, setting, table or number a caller could plan around', () => {
    const words = [...PARTS, ...CAN_DO].flatMap((group) => [group.name, ...group.items.flatMap((item) => [item.name, ...item.today, item.later ?? ''])]);
    words.push(...Object.values(FIRST).flatMap((one) => [one.name, one.line]), ...Object.values(MODEL_NAMES).flatMap((one) => [one.name, one.line]));
    for (const line of words) {
      expect(line).not.toMatch(/\.(ts|tsx|py|yml|json|sql)\b|\/api\/|https?:|[a-z]+_[a-z]+|[A-Z]{3,}_[A-Z]+/);
      expect(line).not.toMatch(/\d+ (a|per) (day|minute|person)|answers a day/i);
      expect(line).not.toMatch(/\u2014/);
    }
  });
});
