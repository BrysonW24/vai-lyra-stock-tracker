#!/usr/bin/env node
/**
 * check:ai-map - the public map of Lyra's AI (/transparency) cannot say something the code does not.
 *
 * The page is drawn from one list, src/lib/ai/system-map/parts.ts. This compares that list with the code,
 * both ways:
 *
 *   1. on the page, not in the code -> every entry names the file that proves it and a piece of that file.
 *   2. in the code, not on the page -> an entry that is not built, or only partly there, names what must
 *      not be in the code yet; and every job in src/lib/ai/ai-components.json has an entry that is built.
 *
 * The routes (src/lib/ai/system-map/routes.ts) are held to the same, a step at a time. So are the limits, the
 * open questions and the jobs (limits.ts): each scheduled job's models are read from its own schedule file.
 *
 * Build, switch or remove a part without changing the list and this fails: change the entry, then its
 * line here. File names live only here, because the page is public and shows none. What can be proved by
 * running code (the models, the guards, the words a reader sees) is in the tests beside the list.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_JOBS, COMING_JOBS, LIMITS, MEASURES, NIGHT_JOBS } from '../src/lib/ai/system-map/limits.ts';
import { CAN_DO, MODEL_NAMES, PARTS } from '../src/lib/ai/system-map/parts.ts';
import { ROUTES } from '../src/lib/ai/system-map/routes.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
/*
 * Proof has to be code. A comment stays behind when the code under it goes, and an import only says a thing
 * could be used, so both are taken out before anything is looked for. Quoted text is matched first and kept, so a web address or a "#" inside it survives.
 */
const QUOTED = String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'`;
const TS = new RegExp(String.raw`(${QUOTED}|${'`'}(?:\\.|[^${'`'}\\])*${'`'})|/\*[\s\S]*?\*/|(?<!\\)//[^\n]*`, 'g');
// A triple-quoted text that opens its own line is a docstring; one that is given a name is a real text.
const PY = new RegExp(String.raw`^[ \t]*[rf]?(?:\"{3}[\s\S]*?\"{3}|'{3}[\s\S]*?'{3})|(\"{3}[\s\S]*?\"{3}|'{3}[\s\S]*?'{3}|${QUOTED})|#[^\n]*`, 'gm');
const IMPORT = { ts: /^import\b[^;]*;/gm, py: /^\s*(?:from \S+ )?import (?:\([^)]*\)|[^\n]*)/gm };
const YML = /(^|\s)#[^\n]*/g;
const codeOf = (file, text) => {
  const comment = /\.(ts|tsx|mjs|js)$/.test(file) ? TS : /\.py$/.test(file) ? PY : /\.ya?ml$/.test(file) ? YML : null;
  const code = comment ? text.replace(comment, (_, kept) => kept ?? '') : text;
  return comment === TS ? code.replace(IMPORT.ts, '') : comment === PY ? code.replace(IMPORT.py, '') : code;
};
const read = (file) => (existsSync(join(ROOT, file)) ? codeOf(file, readFileSync(join(ROOT, file), 'utf8')) : '');
const CHAT = 'src/app/api/ai/chat/route.ts';
const WORKERS = 'workers/stock_scanner';
const FLOWS = '.github/workflows';


const tree = (dir) =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? (/^(node_modules|__pycache__|\..*)$/.test(entry.name) ? [] : tree(`${dir}/${entry.name}`)) : [`${dir}/${entry.name}`],
  );
/** The page's own files are named after the parts, so they prove nothing. */
const FILES = ['src', 'workers', 'supabase'].flatMap(tree).filter((file) => !/ai\/system-map|components\/ai-system/.test(file));

/*
 * One line an entry. `has` is in the code today: a file, and a piece of it. `lacks` must not be there yet:
 * a piece of a file, or any file with such a name.
 */
const NIGHTLY = (name) => [`${FLOWS}/${name}.yml`, /^\s+- cron: /m];

/** An idea tried with pretend money: kept as a trade, and shown with how it went. */
const TRIED_IDEAS = [['src/lib/loop/trades.ts', /export function latestResult/], ['src/components/track-record/TrackRecordView.tsx', /<PretendTrades/]];
/** An idea with no risk to show is not shown at all. */
const RISK_SHOWN = ['src/lib/loop/idea.ts', /idea\.risks\.length > 0/];

/*
 * Four lines that batch 43 and 44 rewrite. Each takes the line as it was and as the batch has it, and nothing else.
 */
/** Ask reads the calendar and the economy side by side, not one after the other. */
const TOGETHER = /(?:readCalendarForAi\(\)|readIposForAi\(\), calendar), readEconomyForAi\(/;
/** The reader's own last message is looked at for hidden orders. */
const ORDERS = /last\?\.role === 'user' && (?:detectInjectionAttempt\(last\.content\)|ordersIn\(last\))/;
/** Asked too much, the group chat sends the figures with no words. */
const BUSY = /return figures\((?:caps\.reason === 'free_pool_exhausted' \? 'used_up' : )?'busy'\)/;

const PART_EVIDENCE = {
  'prices-scores': { has: [[`${WORKERS}/main.py`, /Scanner finished/]] },
  'your-names': { has: [['src/lib/ai/context-card.ts', /goal_target_amount/]] },
  filings: { has: [['src/lib/ai/company-research-live.ts', /\[\.\.\.insiders\.filings\]/]] },
  'fund-moves': { has: [[CHAT, /getFundMovesRead\(/]] },
  news: { has: [['src/lib/world/news.ts', /export async function marketHeadlines/]] },
  calendar: { has: [[CHAT, /readCalendarForAi\(\)/]] },
  economy: { has: [[CHAT, /readEconomyForAi\(/]] },
  'past-chats': { has: [[CHAT, /loadRecentChatTurns\(/]] },
  'your-press': { has: [['src/lib/ai/company-research-live.ts', /story\.tickers\.includes\(symbol\)/]], lacks: [[CHAT, /marketHeadlines|worldNews/], /(bad|your)[-_]press/i] },
  'past-ideas': { lacks: [/\/idea[-_](record|result|history)/i] },
  limits: { has: [['src/lib/ai/answer.ts', /await chargeFreeCaps\(identity\)/]] },
  'hidden-orders': { has: [[CHAT, /detectInjectionAttempt\(/]] },
  'code-only': { has: [[CHAT, /alertRequest\(last\.content\)/], [CHAT, /addRequest\(last\.content\)/], [CHAT, /parseTradeLogIntent\(/], [CHAT, /asksForAdvice/]] },
  'one-pick': { has: [['src/lib/loop/read-idea.ts', /export async function readTodaysIdea/], ['src/app/test-an-idea/page.tsx', /<LoopIdeaCard/]], lacks: [/\/why[-_]this[-_]idea/i] },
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
  'smart-money': { has: [['src/app/smart-money/page.tsx', /await fetchLiveSmartMoney\(/]] },
  ideas: { has: [['src/components/community/ScoutProposals.tsx', /ideas\/brief/]] },
  updates: { has: [['src/app/updates/page.tsx', /latestReadForPage\(/], ['src/app/updates/page.tsx', /readLatestBriefing\(/]] },
  'filing-page': { has: [['src/app/filings/[accession]/page.tsx', /readFilingSummary\(accession\)/]] },
  telegram: { has: [['src/lib/circle/converse.ts', /deps\.complete\(\{ system, prompt/], ['src/lib/circle/handle.ts', /await io\.send\(message\.chatId, privatePointer\(/]] },
  'page-help': { has: [['src/lib/ai/prompts/page-guide.ts', /switch \(path\)/], ['src/lib/ai/prompts/page-guide.ts', /return null/]] },
  'speaks-first': { lacks: [/\/(speaks?|asks?)[-_]first/i] },
  'market-read': { has: [NIGHTLY('free-daily-read')] },
  'evening-news': { has: [NIGHTLY('free-briefing')] },
  'filing-summaries': { has: [NIGHTLY('filing-summaries')] },
  'what-it-does': {
    has: [NIGHTLY('company-facts'), ['workers/company_facts/main.py', /return \{"text": text, "quote": quote/], ['src/app/tickers/[symbol]/page.tsx', /<WhatItDoes symbol=/]],
  },
  'second-look': { has: [NIGHTLY('free-content-review')] },
  'chart-read': { has: [[`${FLOWS}/indicators.yml`, /vars\.ENABLE_INDICATOR_READ == 'true'/]] },
  'telegram-reads': { has: [NIGHTLY('account-reads')] },
  'press-watch': { has: [['src/lib/updates/personalise.ts', /holdingsItems/], [`${WORKERS}/briefing_subscribers.py`, /def personalise/]], lacks: [/\/press[-_]?(watch|match)/i] },
  'looks-into-it': { lacks: [/\/(looks?[-_]into|worry|worries)/i] },
  'idea-results': { has: [['src/lib/trading/pretend-trades.ts', /RESULT_DAYS = \[5, 20, 60\]/], [`${WORKERS}/paper_idea_outcomes.py`, /index_return_/]], lacks: [/src\/.*\/idea[-_](outcome|result)/i] },
  chats: { has: [[CHAT, /appendChatTurns\(/]] },
  'telegram-chats': { has: [['src/lib/circle/store.ts', /TURNS_TTL = 7 \* 86_400/]] },
  'your-trades': { has: [['src/app/api/trades/route.ts', /log_buy_trade/]] },
  'your-alerts': { has: [['src/lib/ai/alert-request.ts', /set_level/]] },
  'your-facts': { has: [['src/app/api/memory/route.ts', /rememberFact\(/], ['src/lib/ai/reader-interests.ts', /listFacts\(client, userId\)/]], lacks: [[CHAT, /listFacts/], ['src/lib/ai/chat-context.ts', /listFacts|person_facts/], ['src/lib/ai/context-card.ts', /listFacts|person_facts/]] },
  'its-ideas': { has: TRIED_IDEAS, lacks: [/\/(kept|its)[-_]ideas?/i] },
  'how-sure': { lacks: [/\/how[-_]sure/i] },
  tests: { has: [[`${FLOWS}/ci.yml`, /App eval sets and guardrails/]] },
  'weekly-test': { has: [NIGHTLY('model-bakeoff-ts')] },
  'usage-record': { has: [['src/lib/ai/usage.ts', /calls: 1,[\s\S]*tokens_out: /]], lacks: [['src/lib/ai/usage.ts', /\b(prompt|answer|question|text|content)\??: string/]] },
  traces: { has: [['src/lib/ai/langfuse/index.ts', /tracer\.traceGeneration\(trace\)/], ['src/lib/ai/langfuse/__tests__/tracer.test.ts', /it\('is metadata only: a prompt and an answer handed in never leave/]], lacks: [['src/lib/ai/langfuse/shape.ts', /\b(input|output|prompt|answer|question|text|content|messages)\??: (string|unknown)/]] },
  'owner-page': { has: [['src/app/ai-ops/page.tsx', /!isFounder\(user\.email\)\) return ownerOnlyPage\(/]] },
  'own-record': { has: TRIED_IDEAS, lacks: [/\/own[-_]record/i] },
  'your-thumbs': { has: [['src/app/api/webhooks/telegram/route.ts', /await recordFeedback\(/]], lacks: [['src/components/chat/ChatWidget.tsx', /ThumbsUp|ThumbsDown/]] },
};

const CAN_DO_EVIDENCE = {
  'in-ask': { has: [[CHAT, /CHAT_ANSWER/]] },
  'many-sources': { has: [[CHAT, TOGETHER]] },
  'on-telegram': { has: [['src/lib/circle/converse.ts', /deps\.complete\(\{ system, prompt/], ['src/lib/circle/handle.ts', /await io\.send\(message\.chatId, privatePointer\(/]] },
  'its-sources': { has: [['src/components/chat/ResearchNotes.tsx', /Behind the read on/], ['src/components/chat/ChatWidget.tsx', /<AnswerMadeFold made=/]] },
  'one-picture': { has: [[CHAT, /async function answerChart/]] },
  'live-charts': { lacks: [/\/(live|touch)[-_]?chart/i] },
  'a-score': { has: [['src/components/SignalDrawer.tsx', /explain-signal/]] },
  'one-company': { has: [['src/components/tickers/ResearchSummary.tsx', /api\/ai\/agent/]] },
  'the-market': { has: [['src/components/market-story/MarketStoryCard.tsx', /market-story/]] },
  'your-day': { has: [['src/components/BriefAiNarration.tsx', /api\/ai\/brief/]] },
  'last-session': { has: [[`${WORKERS}/free_daily_read.py`, /= narrate_open\(sheet, chain\)/]] },
  'tonights-news': { has: [[`${WORKERS}/free_evening_briefing.py`, /= write_items\(candidates/]] },
  'a-filing': { has: [['workers/filing_summaries/guard.py', /return "quote_not_in_filing"/]] },
  'large-investors': { has: [['src/app/smart-money/page.tsx', /await fetchLiveSmartMoney\(/]] },
  'this-page': { has: [['src/lib/ai/prompts/page-guide.ts', /export function pageGuide/]] },
  'charts-100': { has: [['workers/indicators/indicator_read.py', /schema_name="indicator_read"/], [`${FLOWS}/indicators.yml`, /vars\.ENABLE_INDICATOR_READ == 'true'/]] },
  'two-names': { has: [[CHAT, /ROW_LIMIT = 3/]], lacks: [/components\/chat\/.*compar/i] },
  'past-flags': { has: [['src/lib/score-test.ts', /scan_return/]], lacks: [[CHAT, /score-test/], ['src/lib/ai/chat-context.ts', /score-test/]] },
  peers: { has: [['src/lib/ai/company-research.ts', /function peerLines/]] },
  'sell-or-keep': { lacks: [/\/sell[-_]or[-_]keep/i] },
  'by-theme': { has: [['src/lib/ai/chat-context.ts', /THEME_COMPANIES/]] },
  'community-ideas': { has: [['src/components/community/ScoutProposals.tsx', /ideas\/brief/]] },
  'take-a-look': { has: [['src/lib/circle/cues.ts', /cuesOn = \(\): boolean => process\.env\./]] },
  'todays-idea': { has: [['src/app/test-an-idea/page.tsx', /readTodaysIdea\(client, user\.id/], ['src/lib/loop/read-idea.ts', /if \(isWeekend\(date\)\) return/], RISK_SHOWN] },
  'near-yours': { lacks: [/\/(near[-_]yours|similar[-_](name|compan))/i] },
  'your-price': { has: [[`${WORKERS}/alert_engine.py`, /def reader_level_decisions/]] },
  'big-moves': { has: [[`${WORKERS}/alert_engine.py`, /portfolio_price_move_/]] },
  'daily-reads': { has: [NIGHTLY('account-reads'), ['src/lib/preferences/market-reads.ts', /accountReadsOn = \(\): boolean => process\.env\./]] },
  'bad-press': { has: [['src/lib/intelligence-live.ts', /sentiment: asSentiment\(row\.sentiment\)/]], lacks: [/\/bad[-_]press/i, ['src/lib/circle/cues.ts', /\bbad\b|negative|sentiment/i]] },
  'the-reason': { lacks: [/\/alert[-_](reason|why)/i] },
  'a-buy': { has: [['src/app/api/trades/route.ts', /log_buy_trade/]] },
  'watched-names': { has: [['src/lib/ai/add-request.ts', /export function addRequest/]] },
  undo: { has: [['src/app/api/trades/route.ts', /supabase\.rpc\([^\n]*'undo_sell_trade' : 'undo_trade_log'/]] },
  'a-sale': { has: [[CHAT, /parseSellLogIntent\(last\.content/], [CHAT, /side: 'sell'/], ['src/app/api/trades/route.ts', /rpc\('log_sell_trade'/]] },
  'earlier-chats': { has: [[CHAT, /loadRecentChatTurns\(/]] },
  'told-facts': { has: [['src/lib/ai/memory.ts', /export async function rememberFact/]], lacks: [[CHAT, /listFacts/]] },
  'your-interests': { has: [['src/lib/circle/learning.ts', /NOTICED_INTERESTS_ENABLED/]] },
  'kept-ideas': { has: TRIED_IDEAS, lacks: [/\/(kept|its)[-_]ideas?/i] },
  'your-confidence': { lacks: [/\/(how[-_]sure|your[-_]confidence)/i] },
  'price-alert': { has: [['src/lib/ai/alert-request.ts', /offer: \{ type: 'set_level'/], ['src/components/chat/ChatWidget.tsx', /onClick=\{\(\) => runAction\(i\)\}[^>]*>[\s\S]{0,120}Confirm/]] },
  'pretend-trade': { has: [['src/lib/trading/paper-bot.ts', /await runTradeReadiness\(/], ['src/components/TickerDetail.tsx', /<TryWithPretendMoney /], ['src/components/plan/TradePlanCard.tsx', /<TryWithPretendMoney /]], lacks: [[CHAT, /paper[-_]?(bot|trade)/i]] },
};

const GROUP = 'src/lib/circle/converse.ts';
const SEND = 'src/lib/circle/broadcast.ts';
const NOTE = 'src/lib/circle/reads.ts';
const ALERT = 'src/lib/ai/alert-request.ts';
const ENGINE = `${WORKERS}/alert_engine.py`;
const SUMMARY = 'workers/filing_summaries/filing_summary.py';
const NEWS = `${WORKERS}/free_evening_briefing.py`;
const ARTICLE = `${WORKERS}/free_briefing.py`;
const TRY = 'src/lib/trading/paper-try.ts';
const TRADES = 'src/app/api/trades/route.ts';
const NOT_HERE_YET = (name) => ({ lacks: name });

/*
 * One line a step, in order: a file and a piece of it for a step that runs, `null` for one only the reader
 * takes, and NOT_HERE_YET for a step still to come. A route that is not built names what would show it is.
 */
const ROUTE_EVIDENCE = {
  ask: [
    null, [CHAT, /guardAiRoute<ChatRequest>/], [CHAT, ORDERS], [CHAT, /asksForAdvice\(last\.content\)/],
    [CHAT, TOGETHER], NOT_HERE_YET([CHAT, /listFacts/]), NOT_HERE_YET(/\/(choose|pick)[-_]?(a[-_])?(picture|chart)/i),
    [CHAT, /return figuresReply\(/], [CHAT, /tripped Lyra\\'s research-only guardrails/], NOT_HERE_YET([CHAT, /retryNextPoolModel/]),
    NOT_HERE_YET(/guardrails\/.*source/i), [CHAT, /answerChart\(rows\?\.\[0\]/], [CHAT, /void appendChatTurns\(/],
  ],
  morning: [
    [`${FLOWS}/circle-reads.yml`, /cron: '45 21 \* \* 1-5'/], [SEND, /status: 'already_sent'/], [SEND, /'board_unreadable'/],
    NOT_HERE_YET([SEND, /goal-ideas|goal-note/]), [NOTE, /if \(!writer\.ready\(\)\) return null/], NOT_HERE_YET([SEND, /sendPhoto/]), [SEND, /io\.send\(member\.chatId, html, key/],
  ],
  trade: [
    null, [CHAT, /const explicitSale = [^\n]*parseSellLogIntent\(last\.content/], [CHAT, /crossCurrency && !onDevice && !currencyKnown/], NOT_HERE_YET(/\/what[-_]?if/i),
    null, [TRADES, /log_buy_trade/], [TRADES, /supabase\.rpc\([^\n]*'undo_sell_trade' : 'undo_trade_log'/],
  ],
  alert: [
    null, [CHAT, /alertRequest\(last\.content\)/], NOT_HERE_YET([ALERT, /kind: '(percent|date|news)'/]), ['src/components/chat/ChatWidget.tsx', /onClick=\{\(\) => runAction\(i\)\}[^>]*>[\s\S]{0,120}Confirm/],
    [`${FLOWS}/hourly-stock-scanner.yml`, /^\s+- cron: /m], [ENGINE, /def reader_level_decisions/], [ENGINE, /"dedupe_key": f"reader_level:/],
    NOT_HERE_YET(/\/alert[-_](reason|why)/i), [ENGINE, /channel=/],
  ],
  'model-fails': [
    [CHAT, /return figuresReply\(/], NOT_HERE_YET(/\/(answer|ask|question)[-_](queue|later)/i), NOT_HERE_YET(/\/(answer|ask|question)[-_](queue|later)/i),
    ['src/lib/ai/guardrails/schema.ts', /assertNoFabricatedNumbers/],
  ],
  telegram: [
    null, ['src/lib/circle/handle.ts', /if \(!member\) return NOT_OURS/], [GROUP, /replay = history\.slice/], [GROUP, /deps\.snapshot\(\)/], [GROUP, /deps\.chargeCaps\(/],
    [GROUP, BUSY], [GROUP, /guardProse\(answer, \[grounding\]\)/], [GROUP, /outcome: 'answered'/],
  ],
  filing: [
    [`${FLOWS}/filing-summaries.yml`, /cron: '50 11 \* \* \*'/], [SUMMARY, /MAX_PER_RUN/], [SUMMARY, /MAX_FILING_CHARS/], [SUMMARY, /fence\(scr/],
    [SUMMARY, /= write_lines\(chain, filing, text, ask\)/], [SUMMARY, /repeats_an_order\(line\.text, line\.quote\)/], ['workers/filing_summaries/guard.py', /def keep/],
    [SUMMARY, /= judge_lines\(judges, kept, ask\)[\s\S]*len\(supported\) < MIN_LINES/], ['src/app/filings/[accession]/page.tsx', /readFilingSummary\(accession\)/],
  ],
  news: [
    [`${FLOWS}/free-briefing.yml`, /cron: '20 9 \* \* 2-6'/], [NEWS, /def fetch_feeds\(/], [NEWS, /get_page: Callable\[\[str\], PageText \| None\] = fetch_page/], [ARTICLE, /screen\(/], [ARTICLE, /def write_item\(\s*article: Article/], [ARTICLE, /repeats_an_order\(/],
    [ARTICLE, /check_item\(/], ['src/app/api/updates/publish/route.ts', /checkBriefingItem/], ['src/app/updates/page.tsx', /readLatestBriefing\(/],
  ],
  pretend: [
    null, ['src/components/plan/TradePlanCard.tsx', /\{fits && ctx && <TryWithPretendMoney /], null, [TRY, /if \(!verifyClaim\([\s\S]*await executeBotRun\(/],
    ['src/lib/trading/pretend-trades.ts', /RESULT_DAYS = \[5, 20, 60\]/], [`${WORKERS}/paper_idea_outcomes.py`, /index_return_/], ['src/components/track-record/TrackRecordView.tsx', /<PretendTrades/],
  ],
  'speaks-first': [/\/(speaks?|asks?)[-_]first/i, [SEND, /goal-ideas|goal-note/]],
  'own-ideas': [/src\/.*\/idea[-_](outcome|result)/i, /\/own[-_]record/i],
  press: [/\/bad[-_]press/i],
  'how-sure': [/\/how[-_]sure/i],
};

/** Where the page shows each job a model does. */
const JOBS = {
  chat: 'in-ask', explain_signal: 'a-score', daily_brief: 'your-day', findings_view: 'findings', research_analyst: 'one-company',
  trade_readiness: 'pretend-trade', scout_brief: 'community-ideas', market_story: 'the-market', smart_money: 'large-investors',
  circle_chat: 'on-telegram', circle_note: 'daily-reads', daily_read: 'market-read', evening_briefing: 'evening-news',
  company_sentence: 'what-it-does', content_review: 'second-look', filing_summary: 'filing-summaries', indicator_read: 'chart-read',
};

const found = (lack) => (lack instanceof RegExp ? FILES.filter((file) => lack.test(file)) : lack[1].test(read(lack[0])) ? [lack[0]] : []);

function checkRoutes() {
  for (const id of Object.keys(ROUTE_EVIDENCE)) if (!ROUTES.some((route) => route.id === id)) errors.push(`the routes: "${id}" has proof here and is not in the list`);
  for (const { id, state, steps } of ROUTES) {
    const proof = ROUTE_EVIDENCE[id];
    if (!proof) errors.push(`the routes: "${id}" is on the page and has no proof here`);
    else if (state === 'planned') {
      for (const lack of proof) if (found(lack).length) errors.push(`the routes: "${id}" says it is not built, and the code now has it: ${found(lack).join(', ')}`);
    } else if (proof.length !== steps.length) errors.push(`the routes: "${id}" has ${steps.length} steps and ${proof.length} proofs`);
    else
      steps.forEach((step, at) => {
        const one = proof[at];
        const says = `the routes: "${id}", step ${at + 1} "${step.title}"`;
        if (Boolean(step.coming) !== Boolean(one?.lacks)) errors.push(`${says} is ${step.coming ? '' : 'not '}marked as still to come, and its proof says otherwise`);
        else if (step.coming) {
          if (found(one.lacks).length) errors.push(`${says} says it is not built, and the code now has it: ${found(one.lacks).join(', ')}`);
        } else if (!one) {
          if (step.kind !== 'you') errors.push(`${says} is Lyra's to do and nothing proves it`);
        } else if (!one[1].test(read(one[0]))) errors.push(`${says}: ${one[0]} no longer has ${one[1]}`);
      });
  }
}

const OWN_RECORD = [/src\/.*\/idea[-_](outcome|result)/i, /\/own[-_]record/i];
const CHAT_BOX = 'src/components/chat/ChatWidget.tsx';
const ENGINE_TS = 'src/lib/ai/guardrails/engine.ts';
const POLICY = 'src/lib/ai/policy.ts';
const OWNER_PAGE = 'src/app/ai-ops/AiOpsDashboard.tsx';
const NOT_GIVEN = [POLICY, /FORBIDDEN_TOOLS as readonly string\[\]\)\.includes\(tool\)/];

/** What it may never do: "in place" means this code stops it today. */
const LIMIT_EVIDENCE = {
  trade: { has: [['src/lib/trading/broker-adapter.interface.ts', /accepted: false, detail: 'Refused: live execution is disabled in this build\.'/]], lacks: [['src/lib/trading/broker-adapter.interface.ts', /accepted: true/]] },
  figure: { has: [[ENGINE_TS, /assertNoFabricatedNumbers\(/]] },
  promise: { has: [['contracts/guardrails/advice.json', /guaranteed-return claim/], ['src/lib/ai/guardrails/prose.ts', /\.\.\.adviceFindings\(text\)/]] },
  advice: { has: [[CHAT, /asksForAdvice\(last\.content\)/], [GROUP, /const guarded = guardProse\(answer, \[grounding\]\);\s+if \(!guarded\.ok\)/]] },
  consent: { has: [[CHAT_BOX, /onClick=\{\(\) => runAction\(i\)\}[^>]*>[\s\S]{0,120}Confirm/]] },
  orders: { has: [[CHAT, ORDERS], [ARTICLE, /screen\(/]] },
  message: { has: [NOT_GIVEN, [POLICY, /'send_notification'/]] },
  settings: { has: [NOT_GIVEN, [POLICY, /'change_settings'/]] },
  private: { has: [[ENGINE_TS, /'pii-exposure': piiExposure/], [ENGINE_TS, /'secret-leakage': /]] },
  sample: { has: [[CHAT, /signals\.filter\(\(row\) => !row\.sample\)/]] },
  'too-often': { lacks: [/\/(speaks?|asks?)[-_]first/i, [SEND, /goal-ideas|goal-note/]] },
  upside: { has: [['src/components/loop/LoopCards.tsx', /past setups, worst to best/], RISK_SHOWN], lacks: OWN_RECORD },
  rumour: { has: [[GROUP, /`REPORTED BY NEWS OUTLETS/]], lacks: [/\/confirmed[-_]?(or[-_]?)?reported/i] },
  push: { lacks: [/\/how[-_]sure/i] },
  'lucky-few': { lacks: OWN_RECORD },
  deleted: { has: [['src/app/api/memory/route.ts', /await forgetFact\(/]], lacks: [/\/delete[-_]preview/i] },
};

/** What nobody can say yet. */
const MEASURE_EVIDENCE = {
  'answer-right': { has: [NIGHTLY('free-content-review')], lacks: [/\/answer[-_]review/i] },
  useful: { has: [['src/app/api/webhooks/telegram/route.ts', /await recordFeedback\(/]], lacks: [[CHAT_BOX, /ThumbsUp|ThumbsDown/]] },
  cost: { has: [[OWNER_PAGE, /name="Estimated cost"/]] },
  fails: { has: [['src/lib/ai/usage.ts', /export (async )?function countAiOutcome/], [OWNER_PAGE, /pct\(rates\.errorRate\)/]] },
  'ideas-pay': { has: TRIED_IDEAS, lacks: OWN_RECORD },
};

/** What a reader gets when no model answers: the piece of code that gives it. */
const ROUTE = (path) => `src/app/api/${path}/route.ts`;
const NO_WORDS = /return NextResponse\.json\(\{ ok: false, reason/;
const NONE_EVIDENCE = {
  chat: [CHAT, /return figuresReply\(/], circle_chat: [GROUP, BUSY], explain_signal: [ROUTE('ai/explain-signal'), NO_WORDS], daily_brief: [ROUTE('ai/brief'), NO_WORDS],
  findings_view: [ROUTE('findings/genui'), /view: fallback, reason: reply\.reason/], research_analyst: [ROUTE('ai/agent'), NO_WORDS], trade_readiness: ['src/lib/trading/proposal-credentials.ts', /component: 'trade_readiness'/],
  scout_brief: [ROUTE('community/ideas/brief'), NO_WORDS], market_story: [ROUTE('ai/market-story'), NO_WORDS], smart_money: ['src/lib/smart-money-live.ts', /headline: origin\.headline/], circle_note: [NOTE, /if \(!written\) return null/],
};
/** The schedule file each scheduled job's models are named in, and what it leaves when none answers. */
const NIGHT_EVIDENCE = {
  'market-read': ['free-daily-read', [`${WORKERS}/free_daily_read.py`, /NO_MODEL_NOTE = "No model could write/]],
  'evening-news': ['free-briefing', [ARTICLE, /"skip": \{"type": "boolean"\}/]],
  'filing-summaries': ['filing-summaries', [SUMMARY, /len\(supported\) < MIN_LINES/]],
  'what-it-does': ['company-facts', ['workers/company_facts/main.py', /return None, label/]],
  'second-look': ['free-content-review', [`${WORKERS}/open_content_judge.py`, /return None/]],
  'chart-read': ['indicators', ['workers/indicators/read_guard.py', /return \(?f"No read today/]],
};
/** The jobs where a second model checks the first one's words: the code that picks a different model to check. */
const CHECKER_EVIDENCE = {
  'filing-summaries': [SUMMARY, /judges, independent = pick_judge\(chain, writer\)/],
  'what-it-does': ['workers/company_facts/main.py', /judges = \[target for target in chain if target\.model != writer\.model\]/],
};
const COMING_EVIDENCE = {
  'own-order': ['src/lib/ai/free-pool.ts', /poolFor(Job|Component)/], 'chooses-picture': /\/(choose|pick)[-_]?(a[-_])?(picture|chart)/i, 'why-this-idea': /\/why[-_]this[-_]idea/i,
  'confirmed-reported': /\/confirmed[-_]?(or[-_]?)?reported/i, 'looks-into-worry': /\/(looks?[-_]into|worry|worries)/i,
};

const idOf = (target) => (target === 'local:gemma-4-e4b-qat' ? 'small-gemma' : MODEL_NAMES[target.slice(target.indexOf(':') + 1)]?.id ?? target);
const sameIds = (name, list, evidence) => {
  for (const id of new Set([...list, ...Object.keys(evidence)])) if (!list.includes(id) || !evidence[id]) errors.push(`${name}: "${id}" is ${list.includes(id) ? 'on the page and has no proof here' : 'proved here and is not in the list'}`);
};

function checkJobs(components, parts) {
  const inApp = Object.keys(components).filter((id) => components[id].runs === 'app');
  for (const id of inApp) if (!APP_JOBS.some((job) => job.id === id)) errors.push(`the models: a model does "${id}" in the app and the page does not list it`);
  for (const { id } of APP_JOBS) if (!inApp.includes(id)) errors.push(`the models: the page lists "${id}" and no model does it in the app`);
  sameIds('the models', APP_JOBS.map((job) => job.id), NONE_EVIDENCE);
  for (const [id, [file, piece]] of Object.entries(NONE_EVIDENCE)) if (!piece.test(read(file))) errors.push(`the models: "${id}", if none answers: ${file} no longer has ${piece}`);

  const atNight = Object.keys(components).filter((id) => components[id].runs !== 'app').map((id) => JOBS[id]);
  for (const id of atNight) if (!NIGHT_JOBS.some((job) => job.id === id)) errors.push(`the models: "${id}" runs on a schedule and the page does not list it`);
  sameIds('the models', NIGHT_JOBS.map((job) => job.id), NIGHT_EVIDENCE);
  for (const job of NIGHT_JOBS) {
    const [flow, [file, piece]] = NIGHT_EVIDENCE[job.id] ?? ['', ['', /^$/]];
    const chains = [...read(`${FLOWS}/${flow}.yml`).matchAll(/_CHAIN: \$\{\{ (?:vars\.\w+ \|\| )+'([^']+)' \}\}/g)].map((found) => found[1].split(',').map(idOf).join(', '));
    if (!chains.length || chains.some((chain) => chain !== job.order.join(', '))) errors.push(`the models: "${job.id}" says it asks ${job.order.join(', ')}, and ${flow}.yml says ${chains.join(' / ') || 'nothing'}`);
    if (!piece.test(read(file))) errors.push(`the models: "${job.id}", if none answers: ${file} no longer has ${piece}`);
    const part = parts.find((one) => one.id === job.id);
    if (part?.state !== job.state) errors.push(`the models: "${job.id}" is ${job.state} here and ${part?.state} on the map`);
  }
  sameIds('the models, checked by a second', NIGHT_JOBS.filter((job) => job.checks).map((job) => job.id), CHECKER_EVIDENCE);
  for (const [id, [file, piece]] of Object.entries(CHECKER_EVIDENCE)) if (!piece.test(read(file))) errors.push(`the models: "${id}" says a second model checks it, and ${file} no longer has ${piece}`);
  for (const job of NIGHT_JOBS) if (job.checks && !job.order.slice(1).includes(job.checks)) errors.push(`the models: "${job.id}" is checked by "${job.checks}", which it does not ask second`);
  sameIds('the models', COMING_JOBS.map((job) => job.id), COMING_EVIDENCE);
  for (const [id, lack] of Object.entries(COMING_EVIDENCE)) if (found(lack).length) errors.push(`the models: "${id}" says it is not built, and the code now has it: ${found(lack).join(', ')}`);
}

/** Ask's last test: one run, with its day, of models Ask still asks, and marks that can be true. */
function checkAskTest() {
  const test = JSON.parse(read('src/lib/ai/system-map/ask-test.json'));
  const asked = JSON.parse(read('src/lib/ai/model-pool.json')).freePool.map(idOf);
  if (!/^\d{4}-\d\d-\d\d$/.test(test.day) || Date.parse(test.day) > Date.now() + 864e5) errors.push(`Ask's last test: "${test.day}" is not a day it can have run on`);
  if (!test.models.length) errors.push("Ask's last test: no model is listed");
  for (const { id, passed, marked } of test.models) {
    if (!asked.includes(id)) errors.push(`Ask's last test: the page gives marks for "${id}", and Ask no longer asks it`);
    if (!(passed >= 0 && passed <= marked && marked > 0 && marked <= test.questions)) errors.push(`Ask's last test: "${id}" cannot have passed ${passed} of ${marked} when ${test.questions} were asked`);
  }
  const order = test.models.map(({ id }) => asked.indexOf(id));
  if (order.some((at, i) => i && at < order[i - 1])) errors.push("Ask's last test: the models are not in the order Ask tries them, so the list reads as a ranking");
}

function check(name, groups, evidence) {
  const items = groups.flatMap((group) => group.items);
  for (const id of Object.keys(evidence)) if (!items.some((item) => item.id === id)) errors.push(`${name}: "${id}" has proof here and is not in the list`);
  for (const item of items) {
    const { id, state } = item;
    const proof = evidence[id];
    if (!proof) {
      errors.push(`${name}: "${id}" is on the page and has no proof here`);
      continue;
    }
    const { has = [], lacks = [] } = proof;
    for (const [file, piece] of has) if (!piece.test(read(file))) errors.push(`${name}: "${id}" says it is ${state}, and ${file} no longer has ${piece}`);
    for (const lack of lacks) {
      const files = found(lack);
      if (files.length) errors.push(`${name}: "${id}" says it is ${state}, and the code now has it: ${files.join(', ')}`);
    }
    // Something that works, or half works, is proved. Something not built never claims to work.
    if (state !== 'planned' && !has.length) errors.push(`${name}: "${id}" says it is ${state} and nothing proves it`);
    if (state === 'planned' && !has.length && !lacks.length) errors.push(`${name}: "${id}" says it is not built and nothing would notice it being built`);
    if (state === 'planned' && !item.later) errors.push(`${name}: "${id}" does not say what it would do`);
    if (item.later && !['planned', 'partly'].includes(state)) errors.push(`${name}: "${id}" is ${state} and still says what comes later`);
    // A state the app cannot read for itself says the day someone last looked.
    if (state === 'off' && !/^\d{4}-\d\d-\d\d$/.test(item.seen ?? '')) errors.push(`${name}: "${id}" is off and does not say when someone last looked`);
  }
}

check('the map', PARTS, PART_EVIDENCE);
check('what it can do', CAN_DO, CAN_DO_EVIDENCE);
checkRoutes();
check('what it may never do', [{ items: LIMITS }], LIMIT_EVIDENCE);
check('what nobody can say yet', [{ items: MEASURES }], MEASURE_EVIDENCE);
checkAskTest();

const shown = [...PARTS, ...CAN_DO].flatMap((group) => group.items);
const components = JSON.parse(read('src/lib/ai/ai-components.json')).components;
checkJobs(components, shown);
const jobs = Object.keys(components);
for (const job of jobs) {
  const item = shown.find((one) => one.id === JOBS[job]);
  if (!item) errors.push(`jobs: a model does "${job}" and the page does not show it`);
  else if (item.state === 'planned') errors.push(`jobs: a model does "${job}" and the page says "${item.id}" is not built`);
}
for (const job of Object.keys(JOBS)) if (!jobs.includes(job)) errors.push(`jobs: the page shows "${job}" and no model does it any more`);

if (errors.length) {
  console.error('check:ai-map FAILED\n');
  for (const line of errors) console.error(`  - ${line}`);
  console.error('\nThe page is public. Make the lists in src/lib/ai/system-map true, then its line in scripts/check-ai-map.mjs.');
  process.exit(1);
}
console.log(`check:ai-map OK - ${shown.length} entries, ${ROUTES.length} routes, ${LIMITS.length} limits and ${jobs.length} jobs match the code`);
