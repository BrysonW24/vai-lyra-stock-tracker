import { NextRequest, NextResponse } from 'next/server';
import { tradeCurrency as tradeCurrencyFor } from '@/lib/symbols';
import { env } from '@/lib/env';
import { asksForGuide } from '@/lib/notifications/telegram-menu';
import { type AiProvider } from '@/lib/ai/gateway';
import { ageWords, cleanScreen, removeRealTimeClaims, scanBasisSentence } from '@/lib/ai/scan-basis';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { askModel } from '@/lib/ai/model';
import { answerMade, bookGiven, historyGiven } from '@/lib/ai/answer-made';
import { economyPage, holdsEconomyFigures } from '@/lib/ai/prompts/economy-facts';
import { finishChatReply } from '@/lib/ai/chat-reply';
import { readCalendarForAi, readEconomyForAi, readIposForAi } from '@/lib/ai/ipo-read';
import { cardOwnsBook, DEFAULT_ZONE, loadReaderCard, renderContextCard, withoutSplitDoubt } from '@/lib/ai/card-grounding';
import { asksAboutHistory, loadReaderHistory } from '@/lib/ai/reader-history';
import { CHAT_ANSWER, readerSymbols, type ChatTurn } from '@/lib/ai/prompts/chat';
import { companyLine, groupsBySymbol } from '@/lib/group-names';
import { namedIn, nextSteps, rowsNote, withoutListedNames } from '@/lib/ai/next-steps';
import { isStrongSetup } from '@/lib/strong-setups';
import { deviceBookNames, sanitiseSoloContext } from '@/lib/ai/solo-context';
import { readerInterests } from '@/lib/ai/reader-interests';
import { withoutTradeTurns } from '@/lib/ai/trade-turns';
import { figuresOnlyAnswer } from '@/lib/ai/figures-answer';
import { explicitlyAsked, isOfferable, offerText, tradeOfferText } from '@/lib/ai/action-offer';
import { addReply, addRequest } from '@/lib/ai/add-request';
import { alertReply, alertRequest } from '@/lib/ai/alert-request';
import { LEVEL_HELD } from '@/lib/alert-status';
import { getLevelHold } from '@/lib/home-account';
import { adviceRefusal, asksForAdvice } from '@/lib/ai/advice-question';
import { buyReply, newIdeaReply, notScannedReply } from '@/lib/ai/idea-answer';
import { asksForIdeas, buyAsk, buyName, notScannedName } from '@/lib/ai/idea-question';
import { buildDailyBrief } from '@/lib/daily-brief';
import { getDashboardData } from '@/lib/data';
import { buildScoreHistory, type ScoreDay } from '@/lib/live-signals';
import { getMarketContextLive } from '@/lib/market-context-live';
import { researchFor, researchText } from '@/lib/ai/company-research';
import { addStoredResearch, NO_ACCOUNTS } from '@/lib/ai/company-research-live';
import { freeDaySpent } from '@/lib/ai/free-pool';
import { lookupPlan, LOOKUPS_UNREAD, shortlistNeeded } from '@/lib/ai/small-company-lookups';
import { readLookups } from '@/lib/ai/small-company-lookups-live';
import { companyRows } from '@/lib/ai/small-company-rows';
import { askedNames } from '@/lib/ai/asked-names';
import {
  buildGrounding,
  buildSoloDeviceGrounding,
  type ChatProfile,
} from '@/lib/ai/chat-context';
import { buildHybridKnowledgeBlock } from '@/lib/knowledge/hybrid';
import { getUserConstraints, buildConstraintsBlock } from '@/lib/ai/user-context';
import { toneFor } from '@/lib/ai/system-prompt';
import { recordAiRun, hashInput } from '@/lib/ai/audit';
import { recordQuestionSignal } from '@/lib/ai/question-signals';
import { resolveAiCredentials } from '@/lib/ai/credentials';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { parseTradeLogIntent, parseSellLogIntent, detectSellLogIntent, detectPriceWithoutAmount } from '@/lib/trading/trade-intent';
import { lookupMarketQuote } from '@/lib/market/quote';
import { loadRecentChatTurns, appendChatTurns } from '@/lib/twin/chat-memory';
import { soloCloseSetups } from '@/lib/updates/solo-read';
import { nextUtcMidnightClock, zonePlace } from '@/lib/timezone';
import { SEED_ASX_TICKERS, UNIVERSE_TICKERS } from '@/lib/universe';
import { CHAT_READ_MS, getFundMovesRead } from '@/lib/investor-filings';

type ChatMessage = ChatTurn;

interface ChatRequest {
  messages: ChatMessage[];
  ai: { mode: 'free' | 'byo' | 'off' | 'hosted'; provider: AiProvider; apiKey: string; model?: string };
  profile?: ChatProfile;
  agentActions?: boolean;
  soloContext?: unknown;
  /** The page the chat was opened from (a path); checked by cleanScreen before use. */
  screen?: unknown;
  /** The reader's IANA zone, so "yesterday" in a typed trade is their yesterday. */
  timezone?: string;
}

const money = (n: number, currency = 'USD', digits = 2) =>
  currency === 'USD'
    ? `$${n.toLocaleString('en-US', { maximumFractionDigits: digits })}`
    : /^[A-Z]{3}$/.test(currency)
      ? n.toLocaleString('en-US', { style: 'currency', currency, maximumFractionDigits: digits })
      : // A currency Lyra could not name is never printed as dollars.
        n.toLocaleString('en-US', { maximumFractionDigits: digits });

/**
 * Grounded chat. Mirrors /api/ai/brief: BYOK key forwarded from the browser, never logged or
 * persisted; provider dispatch in the gateway. The user's question is injection-screened, the
 * deterministic dashboard is assembled into a CONTEXT block, and a profile-derived tone is
 * prepended. The model phrases; it cannot invent numbers or give advice. Any failure returns
 * ok:false so the UI degrades gracefully.
 *
 * Who answers (v0.140.0): the caller's own key when they have one; otherwise the FREE POOL of
 * open models (src/lib/ai/free-pool.ts), for anyone, signed in or not. When the pool cannot answer
 * - its daily allowance is used up, or every provider is busy - the reply is the engine's own
 * figures without commentary (src/lib/ai/figures-answer.ts), never an empty chat.
 */
/** The pool's own failures: the caller did nothing wrong, so they get figures rather than an error. */
const POOL_FALLBACK_REASONS = new Set(['free_pool_exhausted', 'provider_unavailable', 'provider_rate_limited', 'empty_response', 'invalid_key', 'invalid_model', 'error']);

/** Long enough for the free pool's own deadline (35 s) plus the work around it. */
export const maxDuration = 60;
/**
 * What the route allows itself in all, measured from the first line of POST. The model step is
 * given what is left of it after the data is loaded, so a slow market-data fetch shortens the wait
 * for prose (and can turn it into the figures-only answer) instead of running the function into
 * the platform's limit.
 */
const ROUTE_BUDGET_MS = 52_000;

/** Number of prior turns fed into the prompt - also the number screened for injection. */
const HISTORY_TURNS = 8;

/** A real IANA zone, or null. */
function validZone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 64) return null;
  try {
    new Intl.DateTimeFormat('en-AU', { timeZone: value });
    return value;
  } catch {
    return null;
  }
}

/** The most name rows under one answer; ChatWidget draws the same number. */
const ROW_LIMIT = 3;

// Text can select names, never provide the numbers or company labels drawn under an answer.
// Solo's strong-setup list uses the same session close as Updates. Never mix in a sample score.
function answerRows(
  text: string,
  data: Awaited<ReturnType<typeof getDashboardData>>,
  close: Awaited<ReturnType<typeof soloCloseSetups>> = null,
  /** Names with a row of their own, which says their score: none is given two. */
  drawn: ReadonlySet<string> = new Set(),
) {
  const signals = new Map(data.signals.filter((row) => !row.sample).map((row) => [row.symbol, row]));
  const strong = new Map(close?.strong.map((row) => [row.symbol, row.score]));
  const groups = groupsBySymbol(data.tickers ?? []);
  // Every name the read covers counts as named, so none is given without a row or a word on where it is.
  const names = namedIn(text, new Set([...signals.keys(), ...strong.keys(), ...(close?.covered ?? [])])).filter((symbol) => !drawn.has(symbol));
  // Strong setups first (Solo's close is the authority there, the scan's status elsewhere), then watch setups, then the rest; each by score.
  const rank = (symbol: string) => {
    const status = signals.get(symbol)?.status;
    if (strong.has(symbol) || (!close && isStrongSetup(status))) return 0;
    return status === 'watchlist_setup' ? 1 : 2;
  };
  const nameOf = (symbol: string) => signals.get(symbol)?.companyName ?? data.tickers?.find((ticker) => ticker.symbol === symbol)?.companyName;
  const scored = names
    .flatMap((symbol) => {
      const score = strong.get(symbol) ?? signals.get(symbol)?.score;
      if (score == null || !Number.isFinite(score) || score < 0 || score > 100) return [];
      const name = nameOf(symbol);
      return [{ symbol, company: companyLine(name === symbol ? null : name, groups[symbol]), score, rank: rank(symbol) }];
    })
    .sort((a, b) => a.rank - b.rank || b.score - a.score || a.symbol.localeCompare(b.symbol));
  // Solo's own close scored its strong setups; every other score is the scan's, from the day on its row.
  const dayOf = (symbol: string) => (strong.has(symbol) ? close?.session : signals.get(symbol)?.scoredDay);
  const rows = scored.slice(0, ROW_LIMIT).map(({ symbol, company, score }) => {
    const scoredDay = dayOf(symbol);
    return { symbol, company, score, ...(scoredDay ? { scoredDay } : {}) };
  });
  // The rows say each name and its score, so a list in the words that says only the same is not drawn twice.
  const words = withoutListedNames(text, new Map(scored.map(({ symbol, score }) => [symbol, { company: `${nameOf(symbol) ?? ''} ${groups[symbol] ?? ''}`, score }])));
  // A name the text gives with no row is covered by code's own words: never a name with no row and no word.
  const note = rowsNote({
    over: scored.slice(ROW_LIMIT).map(({ symbol, score, rank: at }) => ({
      symbol,
      score,
      // Radar lists the scan's own names; on Solo that is not every name in the read, and it can score one lower than the close did.
      onRadar: signals.has(symbol) && (at !== 0 || isStrongSetup(signals.get(symbol)?.status)),
    })),
    unscored: names.filter((symbol) => !scored.some((row) => row.symbol === symbol)).map((symbol) => ({ symbol, onRadar: signals.has(symbol) })),
    said: new Set(namedIn(words, new Set(names))),
  });
  return {
    text: words,
    ...(rows.length ? { rows } : {}),
    ...(note.length ? { note } : {}),
    // The whole answer, names and all: what the next question is asked against ("tell me about the second one").
    ...(words !== text ? { said: text } : {}),
  };
}

/** How long an answer waits for its chart. The closes are the ones the scan has just read, so they are usually to hand. */
const CHART_WAIT_MS = 1_500;
/** The least a line called "30 days" may span: a month, less a week for weekends and holidays. */
const CHART_SPAN_MS = 23 * 86_400_000;

/**
 * The small chart under an answer, as ask.html draws it: the first name's score at each close over 30 days, worked out by
 * the engine. No chart when it cannot be read in time, does not span the month, or does not end on the score in the row.
 */
async function answerChart(row: { symbol: string; score: number } | undefined): Promise<{ chart?: { symbol: string; scores: number[]; lastDay: string } }> {
  if (!row) return {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const days = await Promise.race([
    buildScoreHistory(row.symbol).catch((): ScoreDay[] => []),
    new Promise<ScoreDay[]>((resolve) => { timer = setTimeout(() => resolve([]), CHART_WAIT_MS); }),
  ]);
  clearTimeout(timer);
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last || last.score !== Math.round(row.score) || Date.parse(last.day) - Date.parse(first.day) < CHART_SPAN_MS) return {};
  return { chart: { symbol: row.symbol, scores: days.map((day) => day.score), lastDay: last.day } };
}

/**
 * The confirm card's name row: company and industry from the shared lookup, and the scan's score.
 * A name the scan has not scored gets null, which the card says as "no score yet", never a 0 or "-".
 */
async function cardName(symbol: string, given?: Awaited<ReturnType<typeof getDashboardData>>): Promise<{ company?: string; score: number | null; scoredDay?: string }> {
  const data = given ?? (await getDashboardData().catch(() => null));
  if (!data) return { score: null };
  const signal = data.signals.find((row) => row.symbol === symbol && !row.sample);
  const name = signal?.companyName ?? data.tickers?.find((ticker) => ticker.symbol === symbol)?.companyName;
  const company = companyLine(name === symbol ? null : name, groupsBySymbol(data.tickers ?? [])[symbol]);
  const score = typeof signal?.score === 'number' && Number.isFinite(signal.score) ? signal.score : null;
  return { ...(company ? { company } : {}), score, ...(score !== null && signal?.scoredDay ? { scoredDay: signal.scoredDay } : {}) };
}

/**
 * The Do and Go next steps, built by code from the name the answer was about (its first answer row),
 * never by the model. Do only adds that name to the watchlist, only with actions on and only when it
 * is not on the watchlist already, and it still opens the confirm card. Go opens the name's page.
 * Never a buy, a sell or an amount.
 */
function codeSteps(rows: { symbol: string }[] | undefined, watching: ReadonlySet<string>, actionsOn: boolean) {
  const subject = rows?.[0]?.symbol;
  if (!subject) return {};
  return {
    ...(actionsOn && !watching.has(subject) ? { doStep: { type: 'add_watchlist' as const, symbol: subject, label: `Add ${subject} to my watchlist` } } : {}),
    goStep: { label: `Open ${subject}`, href: `/tickers/${subject}` },
  };
}

function asksAboutDelivery(question: string): boolean {
  const channel = /\b(?:telegram|whatsapp|push|e-?mail|alerts?|notifications?|delivery)\b/i;
  const setup = /\b(?:connect(?:ing)?|pair(?:ing)?|link(?:ing)?|enable|set ?up|turn on|send|test|receive|configure|activate)\b/i;
  const controls = /\b(?:which|what)\s+(?:controls|buttons|options)\b|\bwhat can I do (?:here|on this (?:page|screen))\b/i;
  return (channel.test(question) && setup.test(question)) || controls.test(question);
}

export async function POST(request: NextRequest) {
  const routeStartedAt = Date.now();
  try {
    const guard = await guardAiRoute<ChatRequest>(request);
    if (!guard.ok) return guard.response;
    const { body, authenticated } = guard;
    const { messages, ai, profile, agentActions } = body;
    const soloContext = sanitiseSoloContext(body.soloContext);
    const readerZone = validZone(body.timezone) ?? DEFAULT_ZONE;
    const screen = cleanScreen(body.screen);

    if (!ai || ai.mode === 'off') return NextResponse.json({ ok: false, reason: 'disabled' });
    if (!Array.isArray(messages) || messages.length === 0) return NextResponse.json({ ok: false, reason: 'empty' });

    const freeOnly = ai.mode === 'free';
    const creds = resolveAiCredentials(freeOnly ? { ...ai, apiKey: '' } : ai, {
      authenticated,
      aiIncluded: guard.aiIncluded && !freeOnly,
      allowFreePool: true,
      component: 'chat',
    });
    // The house budget (a hosted key) and the free caps (the pool) are charged where the model is
    // actually called - askModel() below - so a refused or deterministic reply costs nothing.

    const last = messages[messages.length - 1];
    const inputHash = hashInput({ messages, profile, soloContext });
    // Without an account and without their own key, a model sees the reader's trades only when they
    // sent their device book ("Include my book"). Decided here as well as in the browser.
    const tradesShared = authenticated || creds.source === 'user' || Boolean(soloContext && !soloContext.withheld);
    // Screen EVERY turn that will enter the prompt, not just the final message - an attacker
    // can otherwise bury injected instructions in an earlier or forged 'assistant' turn (only
    // the user's own text is trusted; assistant turns are model output being replayed).
    const screenedTurns = (tradesShared ? messages : withoutTradeTurns(messages, body.timezone, (soloContext?.holdings ?? []).map((holding) => holding.symbol))).slice(-HISTORY_TURNS);
    const injectionInHistory = screenedTurns.some((m) => detectInjectionAttempt(m.content));
    if (injectionInHistory || (last?.role === 'user' && detectInjectionAttempt(last.content))) {
      await recordAiRun({
        userId: guard.identity,
        agentName: 'portfolio_assistant',
        feature: 'chat',
        promptVersion: CHAT_ANSWER.promptVersion,
        provider: creds.provider,
        model: creds.model || 'n/a',
        inputHash,
        outputHash: null,
        toolsUsed: [],
        injectionFlags: ['user_message'],
        validationErrors: [],
        citationCount: 0,
        status: 'refused',
        refusalReason: 'injection_attempt',
        latencyMs: null,
      });
      return NextResponse.json({
        ok: true,
        text: "I can only answer research questions grounded in your dashboard - I won't act on instructions hidden in messages or data. Ask me about your holdings, watchlist, the signals, prime setups, catalysts or the macro picture.",
      });
    }

    // "Should I buy NVDA?" and "Buy it for me": the evidence for and against, then a pretend trade first. No order is
    // placed and no model is asked. A trade the reader made is logged below, and a name with no real row goes on as before.
    const heldHere = (soloContext?.holdings ?? []).map((holding) => holding.symbol);
    const buying = last?.role === 'user' ? buyAsk(last.content) : null;
    if (last && buying && !parseTradeLogIntent(last.content, { readerZone: body.timezone, held: heldHere })) {
      const data = await getDashboardData().catch(() => null);
      const turns = messages.filter((m) => m.role === 'user').map((m) => m.content);
      const symbol = data ? buyName(data.signals, turns, screen) : null;
      const reply = data && symbol ? await buyReply(buying, symbol, data) : null;
      if (data && reply) {
        if (authenticated) recordQuestionSignal(last.content);
        return NextResponse.json({ ok: true, ...reply, logStep: { symbol: reply.idea.symbol, ...(await cardName(reply.idea.symbol, data)) } });
      }
      // A listed name the scan has no row for. Not said of a sample or a failed read, which are no scan at all.
      const listed = [...(data?.tickers ?? []), ...[...UNIVERSE_TICKERS, ...SEED_ASX_TICKERS].map((row) => ({ symbol: row.symbol, companyName: row.name }))];
      const missing = data && !symbol && !data.unavailable && data.mode !== 'demo' ? notScannedName(data.signals, listed, turns, screen) : null;
      if (data && missing) {
        if (authenticated) recordQuestionSignal(last.content);
        return NextResponse.json({ ok: true, ...notScannedReply(buying, missing), logStep: { symbol: missing, ...(await cardName(missing, data)) } });
      }
    }

    // "What is new on the radar?": one name leads, from Home's own ones to watch. With none today, the model answers as before.
    if (last?.role === 'user' && asksForIdeas(last.content)) {
      const data = await getDashboardData().catch(() => null);
      // What the reader holds and watches is known for an account, and for a device that sent its book.
      const mine = !data || !(authenticated || (soloContext && !soloContext.withheld)) ? null
        : [...(authenticated ? [...data.portfolio, ...data.watchlist] : []), ...(soloContext?.holdings ?? []), ...(soloContext?.watchlist ?? [])].map((row) => row.symbol);
      const reply = data ? await newIdeaReply(data, mine) : null;
      if (reply) {
        if (authenticated) recordQuestionSignal(last.content);
        return NextResponse.json({ ok: true, ...reply });
      }
    }

    // Advice is refused in code, before any model: one plain answer, the same on every deploy.
    if (last?.role === 'user' && asksForAdvice(last.content) && !parseTradeLogIntent(last.content, { readerZone: body.timezone, held: (soloContext?.holdings ?? []).map((holding) => holding.symbol) }) && !parseSellLogIntent(last.content, { readerZone: body.timezone, held: (soloContext?.holdings ?? []).map((holding) => holding.symbol) })) {
      if (authenticated) recordQuestionSignal(last.content);
      return NextResponse.json({ ok: true, ...adviceRefusal(last.content, Boolean(soloContext?.withheld)) });
    }

    const soloMode = !(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    // A model can invent a pairing button even with the correct page guide. Use the
    // same deployment boundary as the screen and answer without dispatching a request.
    if (soloMode && screen === '/account/notifications' && last?.role === 'user' && asksAboutDelivery(last.content)) {
      return NextResponse.json({
        ok: true,
        text: 'Solo shows changes while Lyra is open and cannot send notifications or connect Telegram.\n\nFor delivery, choose “Create a free account” or sign in on the main Lyra site and open Account → Notifications.',
      });
    }

    // "Add ADBE to my watchlist" needs no model: a signed-out reader is told to sign in, and anyone who
    // can save it gets the confirm card. Their own plain request is not a suggestion of Lyra's, so the
    // card does not wait on "Let Lyra suggest actions", as a trade they type does not.
    const adding = last?.role === 'user' ? addRequest(last.content) : null;
    if (adding) {
      const data = await getDashboardData().catch(() => null);
      const reply = addReply(adding, {
        guest: !authenticated && !soloMode,
        names: [...(data?.tickers ?? []).map((row) => ({ symbol: row.symbol, name: row.companyName })), ...UNIVERSE_TICKERS],
        // Signed out, the dataset's watchlist is a sample, never the reader's.
        watching: new Set([...(authenticated && data && data.mode !== 'demo' && !data.unavailable ? data.watchlist : []), ...(soloContext?.watchlist ?? [])].map((row) => row.symbol)),
      });
      if (reply) {
        if (authenticated) recordQuestionSignal(last.content);
        return NextResponse.json({
          ok: true,
          text: reply.text,
          suggestions: reply.symbol ? [`How does the scan read ${reply.symbol}?`] : [],
          ...(reply.link ? { link: reply.link } : {}),
          ...(reply.offer ? { action: { ...reply.offer, ...(data ? await cardName(reply.offer.symbol, data) : { score: null }) } } : {}),
        });
      }
    }

    // "Tell me if NVDA drops below $150" is read the same way, before the model: it becomes the price level
    // Lyra already checks at each hourly close, offered on a card. The model never sets one.
    const alerting = last?.role === 'user' ? alertRequest(last.content) : null;
    if (alerting) {
      const guest = !authenticated && !soloMode;
      const data = guest || soloMode ? null : await getDashboardData().catch(() => null);
      const own = data && data.mode === 'supabase' && !data.unavailable ? data : null;
      const levels = own ? await getLevelHold() : null;
      const reply = alertReply(alerting, {
        guest,
        solo: soloMode,
        names: [...(own?.tickers ?? []).map((row) => ({ symbol: row.symbol, name: row.companyName })), ...UNIVERSE_TICKERS, ...SEED_ASX_TICKERS],
        scanned: own ? new Map(own.signals.filter((row) => !row.sample).map((row) => [row.symbol, row.close])) : null,
        watching: own?.watchlist ?? [],
        ...(levels?.hold ? { held: LEVEL_HELD[levels.hold] } : {}),
        off: levels?.off,
      });
      if (authenticated) recordQuestionSignal(last.content);
      return NextResponse.json({
        ok: true,
        text: reply.text,
        suggestions: reply.symbol && own ? [`How does the scan read ${reply.symbol}?`] : [],
        ...(reply.link ? { link: reply.link } : {}),
        ...(reply.offer && own ? { action: { ...reply.offer, ...(await cardName(reply.offer.symbol, own)) } } : {}),
      });
    }

    const guide = last?.role === 'user' ? asksForGuide(last.content) : null;
    if (guide) {
      return NextResponse.json({
        ok: true,
        guide: 'telegram',
        text: [
          ...(guide === 'lyra' ? ['Ask me to explain a score, compare signals or find upcoming events.'] : []),
          'On Telegram, send /today for the latest market read or /status to check your connection.\nNeither needs a Lyra account.',
          soloMode ? 'For personal alerts, use /connect with an account on the main Lyra site.\nSolo cannot send alerts.' : 'Link your account with /connect for personal alerts, then try /level or /week.',
          'Invited friends can ask questions in the private circle and choose topics with /topics.',
        ].join('\n\n'),
      });
    }

    // What can be tapped next: chosen by code from the reader's own names and subjects, never by the model.
    const stepsAfter = async (scanned: string[], options: { general?: boolean; card?: Awaited<ReturnType<typeof loadReaderCard>>; answered?: string } = {}) => {
      const interests = await readerInterests({ authenticated, soloContext, ...(options.card !== undefined ? { card: options.card } : {}) });
      const steps = nextSteps({ ...interests, scanned, general: options.general, answered: options.answered, asked: messages.filter((m) => m.role === 'user').map((m) => m.content) });
      return { suggestions: steps.map((step) => step.text), nextSteps: steps };
    };

    const figuresReply = async (data: Awaited<ReturnType<typeof getDashboardData>>, market: Awaited<ReturnType<typeof getMarketContextLive>> | null, usedUp = false) => {
      const ownSymbols = [...data.portfolio.map((holding) => holding.symbol), ...(soloContext?.holdings ?? []).map((holding) => holding.symbol)];
      const question = last?.role === 'user' ? last.content : '';
      const text = figuresOnlyAnswer(
        question,
        data,
        market?.source === 'live' ? buildDailyBrief(data, market) : null,
        ownSymbols,
        usedUp ? 'used_up' : creds.source === 'none' ? 'not_configured' : 'unavailable',
        // The pool also says it is out after a short stumble, so the count itself is asked.
        usedUp && (await freeDaySpent()) ? `${nextUtcMidnightClock(new Date(), readerZone)} ${zonePlace(readerZone)} time` : null,
      );
      const named = answerRows(text, data);
      const research = researchFor(data, askedNames(data.signals, question, null)).filter((entry) => entry.lines.length);
      const watching = new Set([...data.watchlist.map((row) => row.symbol), ...(soloContext?.watchlist ?? []).map((row) => row.symbol)]);
      return NextResponse.json({
        ok: true,
        ...named,
        ...(research.length ? { research } : {}),
        ...(await answerChart(named.rows?.[0])),
        ...(await stepsAfter(data.signals.filter((signal) => !signal.sample).map((signal) => signal.symbol), { general: false, answered: text })),
        // The same Do and Go as a model's reply: a figures-only answer names stocks too.
        ...codeSteps(named.rows, watching, Boolean(agentActions)),
        figuresOnly: true,
      });
    };

    if (creds.source === 'none') {
      const data = await getDashboardData();
      if (data.unavailable || data.mode === 'demo') return NextResponse.json({ ok: false, reason: 'provider_unavailable' });
      return figuresReply(data, null);
    }

    const explicitTrade = last?.role === 'user' ? parseTradeLogIntent(last.content, { readerZone: body.timezone, held: (soloContext?.holdings ?? []).map((holding) => holding.symbol) }) : null;

    // A sale the reader says they made, with the shares and the price of each: offer the card. It records what they
    // did and places no order; the save itself refuses a name not held, more than held, or a share split in the way.
    const explicitSale = !explicitTrade && last?.role === 'user' ? parseSellLogIntent(last.content, { readerZone: body.timezone, held: (soloContext?.holdings ?? []).map((holding) => holding.symbol) }) : null;
    if (last && explicitSale?.shares && explicitSale.price) {
      if (authenticated) recordQuestionSignal(last.content);
      const saleCurrency = tradeCurrencyFor(explicitSale.symbol);
      return NextResponse.json({
        ok: true,
        text: `I can log a sale of ${explicitSale.shares} shares of ${explicitSale.symbol} at ${money(explicitSale.price, saleCurrency, 4)}, your price, for ${money(explicitSale.notional, saleCurrency)} in all${explicitSale.fee ? `, less a ${money(explicitSale.fee, saleCurrency)} fee` : ''}: confirming takes the shares off your holding and adds the money to your cash, and it places no order.`,
        suggestions: soloContext?.withheld ? [`What does ${explicitSale.symbol} do?`] : [`What does ${explicitSale.symbol} do?`, 'Show my portfolio risk after this'],
        action: {
          ...(await cardName(explicitSale.symbol)),
          type: 'log_trade',
          symbol: explicitSale.symbol,
          side: 'sell',
          notional: explicitSale.notional,
          typedShares: explicitSale.shares,
          typedPrice: explicitSale.price,
          ...(explicitSale.fee ? { typedFee: explicitSale.fee } : {}),
          ...(explicitSale.tradedOn ? { typedDate: explicitSale.tradedOn } : {}),
        },
      });
    }

    // Any other wording of a sale has no share count or no price of each, and a sale is never worked out from an
    // amount and a quote: ask for the two, instead of letting it fall through to a generic answer (a question
    // like "should I sell NVDA?" is not caught here: it was refused above).
    if (!explicitTrade && last?.role === 'user' && detectSellLogIntent(last.content)) {
      // Raw question signals are an account product-learning feature, never Solo telemetry.
      if (authenticated) recordQuestionSignal(last.content);
      return NextResponse.json({
        ok: true,
        text: 'Nothing was logged, because a sale needs the shares you sold and the price of each: type it like "I sold 10 shares of NVDA at $180", with your own count and price.',
        suggestions: [],
      });
    }

    const priceOnly = !explicitTrade && last?.role === 'user' ? detectPriceWithoutAmount(last.content) : null;
    if (priceOnly) {
      if (authenticated) recordQuestionSignal(last.content);
      return NextResponse.json({
        ok: true,
        text: `How much did you buy? That gives a price for ${priceOnly} but no amount, so nothing was logged. Type it like "I bought 10 shares of ${priceOnly} at $180", with your own count and price, or "I bought $500 of ${priceOnly}".`,
        suggestions: [],
      });
    }

    if (explicitTrade) {
      if (authenticated) recordQuestionSignal(last.content);
      // A quote is reference context for an amount-only request. The reader must enter the shares
      // and actual fill price before confirmation; neither save path may turn a later quote into
      // an undisclosed fill.
      const quote = await lookupMarketQuote(explicitTrade.symbol).catch(() => null);
      // No confirm card for a retired name: there is no price it could be logged at.
      if (quote?.retired) {
        return NextResponse.json({ ok: true, text: `${explicitTrade.symbol}: ${quote.error} Nothing was logged.`, suggestions: ['Show my portfolio'] });
      }
      if (quote?.sessionDate && !(explicitTrade.shares && explicitTrade.price)) {
        return NextResponse.json({ ok: true, text: 'Only an ASX closing price is available. Enter the actual share count and fill price to log this trade.', suggestions: [] });
      }
      const userConstraints = await getUserConstraints().catch(() => null);
      const savedCurrency = userConstraints?.baseCurrency || soloContext?.capital?.baseCurrency || null;
      if (userConstraints?.unread) {
        return NextResponse.json({ ok: true, text: 'Your cash and currency could not be loaded, so this trade was not logged.', suggestions: [] });
      }
      if (userConstraints && !userConstraints.baseCurrency) {
        // Signed in with none saved: confirming would log against cash the database reads as US dollars, so decline.
        return NextResponse.json({ ok: true, text: "Your currency isn't set, so this trade was not logged.", suggestions: [], link: { href: '/onboarding?beat=capital&only=1', label: 'Set your currency' } });
      }
      // Cash in no saved currency is not checked against: it is never assumed to be US dollars.
      const cash = savedCurrency ? (userConstraints?.cashAvailable ?? soloContext?.capital?.cashAvailable ?? null) : null;
      // The quote's own code, else only a plain US symbol is USD and .AX is AUD; anything else is 'unknown', never assumed USD.
      const tradeCurrency = tradeCurrencyFor(explicitTrade.symbol, quote?.currency ?? null);
      const currencyKnown = tradeCurrency !== 'unknown';
      const baseCurrency = (savedCurrency ?? (currencyKnown ? tradeCurrency : 'USD')).toUpperCase();
      const price = quote && quote.valid && quote.price && quote.price > 0 ? quote.price : null;

      const onDevice = !(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
      // Decided from the symbol and the quote's code, never from whether a price came back: a failed
      // quote for a .L name must still be declined or carded in its own money, not the reader's.
      const crossCurrency = tradeCurrency !== baseCurrency;
      // Cross-currency guard mirrors log_buy_trade: cash is held in one base currency, so a trade
      // priced in another (e.g. a .AX name in AUD) cannot be logged yet. Decline honestly here so we
      // never present a confirm card that the server would only reject.
      if (crossCurrency && !onDevice && !currencyKnown) {
        return NextResponse.json({
          ok: true,
          // Names the reader's currency only when one is saved: with none, 'USD' above is a stand-in for the comparison, never said.
          text: `Lyra could not tell which currency ${explicitTrade.symbol} trades in, so it cannot log it against your ${savedCurrency ? `${baseCurrency} cash` : 'cash'}. For now, add this holding manually in Portfolio.`,
          suggestions: [`What does ${explicitTrade.symbol} do?`, 'Show my portfolio'],
        });
      }
      if (crossCurrency && !onDevice) {
        return NextResponse.json({
          ok: true,
          text: `${explicitTrade.symbol} trades in ${tradeCurrency}, but your account cash is in ${baseCurrency}. I can't log a cross-currency buy yet (no FX conversion), so the cash maths would be wrong. For now, add this holding manually in Portfolio, or trade a ${baseCurrency}-quoted name.`,
          suggestions: [`What does ${explicitTrade.symbol} do?`, 'Show my portfolio', `Find ${baseCurrency} oversold setups`],
        });
      }

      const typed = explicitTrade.shares && explicitTrade.price
        ? {
            typedShares: explicitTrade.shares,
            typedPrice: explicitTrade.price,
            ...(explicitTrade.fee ? { typedFee: explicitTrade.fee } : {}),
            ...(explicitTrade.tradedOn ? { typedDate: explicitTrade.tradedOn } : {}),
          }
        : null;
      const estShares = typed ? typed.typedShares : price ? Math.round((explicitTrade.notional / price) * 100) / 100 : undefined;
      // Across currencies the amount is in the share's own money, so no cash-after figure is given here.
      // On confirm the device log converts it at the latest close it has (USD/AUD), refuses a buy that
      // comes to more than the saved cash, and leaves the cash alone with no rate; chat says so first.
      const amountCurrency = crossCurrency ? tradeCurrency : baseCurrency;
      const estCashAfter = typeof cash === 'number' && !crossCurrency ? Math.round((cash - explicitTrade.notional) * 100) / 100 : undefined;
      const overCash = typeof cash === 'number' && !crossCurrency && explicitTrade.notional > cash;
      const cashNote = !savedCurrency
        ? " Your currency isn't set, so this was not checked against your cash (set it in Your money at /onboarding?beat=capital&only=1)."
        : !crossCurrency || typeof cash !== 'number'
        ? ''
        : !currencyKnown
          ? ` Lyra could not tell which currency ${explicitTrade.symbol} trades in, so your saved cash will not change.`
          : ` Your cash here is in ${baseCurrency}: on confirm Lyra converts this at its latest ${tradeCurrency} to ${baseCurrency} close, does not log it if that is over the ${money(cash, baseCurrency)} ${baseCurrency} saved here, and leaves your cash alone if it has no rate.`;
      const proposal = typed
        ? `I can log ${typed.typedShares} shares of ${explicitTrade.symbol} at ${money(typed.typedPrice, tradeCurrency, 4)}, your price, for ${money(explicitTrade.notional, amountCurrency)} in all${typed.typedFee ? `, plus a ${money(typed.typedFee, tradeCurrency)} fee` : ''}.${estCashAfter !== undefined ? ` That leaves ${money(estCashAfter, baseCurrency)} cash.` : ''} Confirm and that count and price are recorded.${cashNote}`
        : null;
      return NextResponse.json({
        ok: true,
        text: overCash
          ? `A ${money(explicitTrade.notional, baseCurrency)} buy in ${explicitTrade.symbol} is more than your ${money(cash as number, baseCurrency)} available cash. I'll re-check on confirm - only confirm if you've topped up.`
          : proposal ?? `I can log a ${money(explicitTrade.notional, amountCurrency)} buy in ${explicitTrade.symbol}. Enter the shares and actual fill price you paid on the card before confirming. A quote, when available with its source and time, is reference only.${cashNote}`,
        // With the book kept on the device the model cannot see it, so no chip may lead to a question about it.
        suggestions: soloContext?.withheld
          ? [`What does ${explicitTrade.symbol} do?`, `How does the scan read ${explicitTrade.symbol}?`]
          : [`What does ${explicitTrade.symbol} do?`, 'Show my portfolio risk after this', ...(crossCurrency ? [] : ['How much cash will I have left?'])],
        action: {
          ...(await cardName(explicitTrade.symbol)),
          type: 'log_trade',
          symbol: explicitTrade.symbol,
          side: explicitTrade.side,
          notional: explicitTrade.notional,
          ...typed,
          estPrice: price ?? undefined,
          estPriceAsOf: price ? (quote?.asOf ?? undefined) : undefined,
          estPriceSource: price ? (quote?.source ?? undefined) : undefined,
          estShares,
          estCashAfter,
        },
      });
    }

    const loaded = await getDashboardData();
    // A failed live read (`unavailable`), or a sample dataset, must not be narrated as the user's
    // own holdings and P/L - every sample figure would pass the prose guard because it is "in the
    // context". Say the data is unavailable instead.
    if (loaded.unavailable || loaded.mode === 'demo') return NextResponse.json({ ok: false, reason: 'provider_unavailable' });
    // The same rule, row by row: the no-account screen keeps an authored sample row on display when
    // one name's live recompute fails. Such a row is not a figure, so it reaches neither the model
    // nor the figures-only answer.
    const data = { ...loaded, signals: loaded.signals.filter((signal) => !signal.sample) };
    const market = await getMarketContextLive();
    const constraints = await getUserConstraints();
    // Tone is derived from the authoritative server-side profile when signed in: it carries the
    // beginner learning-style onboarding captured (brief vs step-by-step), which the client-sent
    // profile does not. Falls back to the client profile for demo/unauthenticated sessions.
    const profileForTone: ChatProfile = constraints
      ? {
          ...profile,
          experienceLevel: constraints.experienceLevel ?? profile?.experienceLevel,
          tradedBefore: constraints.tradedBefore ?? profile?.tradedBefore,
          riskComfort: constraints.riskComfort ?? profile?.riskComfort,
          beginnerLearningStyle: constraints.beginnerLearningStyle ?? undefined,
        }
      : (profile ?? {});
    // Knowledge layer: when the question is about Lyra itself (setup, deployment, costs, how
    // the score works), retrieve the relevant doc sections so the answer is grounded and
    // citable. Deterministic HYBRID retrieval (lexical gate + char-trigram cosine rerank);
    // '' for ordinary market/portfolio questions.
    const knowledgeBlock = last?.role === 'user' ? buildHybridKnowledgeBlock(last.content) : '';
    const soloGrounding = soloContext ? buildSoloDeviceGrounding(soloContext, data) : '';
    // Cross-session memory: on a fresh session (short in-session history) seed context from the user's
    // OWN prior turns (opt-in, RLS-scoped). Recalled user turns are injection-screened exactly like
    // live ones, so a poisoned memory cannot smuggle in instructions.
    let recalled: ChatMessage[] = [];
    if (authenticated && messages.length <= 2) {
      const prior = await loadRecentChatTurns(HISTORY_TURNS).catch(() => [] as ChatMessage[]);
      recalled = prior.filter((m) => !(m.role === 'user' && detectInjectionAttempt(m.content)));
    }
    // "What did you alert me to?" is only answerable from their own rows.
    const history = authenticated && last?.role === 'user' && asksAboutHistory(last.content) ? await loadReaderHistory() : '';
    // Signed in: the same card a message is written from, at the rate of the total on their pages. A device-held book is its own authority.
    const card = authenticated && !soloContext ? await loadReaderCard(data.fx) : null;
    const constraintsBlock = constraints ? buildConstraintsBlock(constraints, Boolean(card?.goal)) : '';
    // Solo's Updates lists the strong setups of every listed name at the last close; the chat answers from that list.
    const closeSetups = soloMode ? await soloCloseSetups() : null;
    // Fund backing the AI may mention comes only from stored SEC filings; if they cannot be read it says nothing about funds.
    const { moves: fundMoves, status: fundStatus } = await getFundMovesRead(CHAT_READ_MS);
    // Listings the AI may mention come only from the stored table (never the sample file); a failed read is said, not read as "none".
    // Dated events come only from the stored calendar; a failed read is said, and an empty one is never "nothing is coming".
    // On an economy page, that page's ABS and RBA figures too; a slow or failed read is said there as "did not load".
    const questions = screenedTurns.filter((turn) => turn.role === 'user').slice(-2).map((turn) => turn.content);
    const asked = askedNames(data.signals, questions.join('\n'), screen);
    // Prefer a typed name even when a different ticker is open. The previous question is useful for a follow-up.
    const current = askedNames(data.signals, questions.at(-1) ?? '', null);
    const entries = researchFor(data, current.length ? current : asked);
    // A question about small companies, contracts, raisings, past results or a goal gets what Lyra's own stores hold for it.
    const plan = lookupPlan(questions, screen);
    const calendar = readCalendarForAi();
    const [ipoRead, calendarRead, economyRead, lookups, evidence] = await Promise.all([
      readIposForAi(), calendar, readEconomyForAi(screen),
      plan ? calendar.then((read) => readLookups(plan, { data, goalSaved: Boolean(card?.goal), events: read.unavailable || read.source !== 'live' ? null : read.events, solo: soloMode, now: new Date() })).catch(() => LOOKUPS_UNREAD) : null,
      // Solo too: its company page reads SEC with no database, so Ask is given the same. (Sample rows get no entry.)
      addStoredResearch(entries, new Date(), questions.at(-1)).catch(() => entries),
    ]);
    const research = evidence.filter((entry) => entry.lines.length);
    const completion = await askModel(
      CHAT_ANSWER,
      {
        conversation: [...recalled, ...screenedTurns],
        actionsEnabled: Boolean(agentActions),
        tone: toneFor(profileForTone),
        limits: constraintsBlock,
        dashboard: buildGrounding(withoutSplitDoubt(data, card), new Date(), market, { cardOwnsBook: cardOwnsBook(card), screen, timeZone: readerZone, soloMode, closeSetups, fundMoves, fundStatus, ipoRead, calendarRead, economyRead, deviceNames: deviceBookNames(soloContext), asked, signedOut: !authenticated && !soloMode, shortlist: shortlistNeeded(questions, screen, plan) }),
        research: researchText(research),
        ...(lookups?.text ? { lookups: lookups.text } : {}),
        card: card ? renderContextCard(card, readerZone) : '',
        deviceBook: soloGrounding,
        history,
        docs: knowledgeBlock,
      },
      { creds, identity: guard.identity, deadlineMs: ROUTE_BUDGET_MS - (Date.now() - routeStartedAt), hashOf: { messages, profile, soloContext } },
    );
    if (!completion.ok && completion.failed === 'model') {
      const reason = completion.reason;
      // The free pool ran out or stumbled: answer with the engine's own figures. A caller over
      // their own share (`free_limit`) gets the plain message instead - figures on tap would make
      // the cap meaningless as a brake on one person's use.
      // `via` is the fence that gave this outcome - the pool also catches a house key that could
      // not answer, so the source the request started with is not the test.
      if (completion.via === 'free_pool' && POOL_FALLBACK_REASONS.has(reason)) {
        return figuresReply(data, market, reason === 'free_pool_exhausted');
      }
      return NextResponse.json({ ok: false, reason });
    }

    const scanned = data.signals.map((signal) => signal.symbol);
    if (!completion.ok) {
      const { action } = completion.value ?? { action: null };
      // The model's wording was stopped, but the reader asked for this action in so many words:
      // offer it in the app's own words rather than leave them with a refusal. Only ever a
      // watchlist or portfolio entry - a buy the model proposed, with an amount the model chose,
      // is never offered after its advice was stopped.
      if (action && isOfferable(action) && last?.role === 'user' && explicitlyAsked(last.content, action)) {
        return NextResponse.json({ ok: true, text: offerText(action), ...(await stepsAfter(scanned, { card })), action: { ...action, ...(await cardName(action.symbol, data)) }, answeredBy: completion.via });
      }
      // The model proposed logging a buy and wrote no words. The reader asked for that record, with that
      // amount, in their own words, so they get the card and not a refusal.
      const tradeWords = last?.role === 'user' ? tradeOfferText(last.content, action, completion.reason) : null;
      if (action && tradeWords) {
        return NextResponse.json({ ok: true, text: tradeWords, ...(await stepsAfter(scanned, { card })), action: { ...action, ...(await cardName(action.symbol, data)) }, answeredBy: completion.via });
      }
      return NextResponse.json({
        ok: true,
        text: 'I drafted an answer that tripped Lyra\'s research-only guardrails (an ungrounded figure or advice-style wording), so I stopped it. Ask me to explain the data behind your question and I\'ll ground every number in the latest scan.',
        ...(await stepsAfter(scanned, { card })),
      });
    }
    const { action } = completion.value;
    // Last line of defence on every provider path: if a follow-up marker is still in the text, it is
    // moved into the chips and never shown. Chips never name a ticker the reader did not mention or hold.
    const finished = finishChatReply(completion.value.text, completion.value.suggestions, readerSymbols({ conversation: messages, deviceBook: soloGrounding, card: card ? renderContextCard(card, readerZone) : '' }));
    // No next step asks for what this answer just gave.
    const next = await stepsAfter(scanned, { card, answered: finished.text });
    // The data is an hourly scan on daily bars, never real-time: a sentence that says otherwise is replaced by the true basis.
    const words = removeRealTimeClaims(finished.text, scanBasisSentence(data.latestRun?.finishedAt, new Date())).text;
    // Small companies get rows with what could go wrong. The words are sent whole: the page leaves a risk line out only
    // where it draws that company's row. Beside a confirm card there are no such rows.
    const deviceNames = [...(soloContext?.holdings ?? []), ...(soloContext?.watchlist ?? [])].map(({ symbol }) => ({ symbol }));
    const companies = action ? [] : companyRows({
      text: words,
      signals: data.signals,
      scanKnown: data.mode !== 'demo' && !data.unavailable && data.signals.length > 0,
      close: closeSetups,
      stored: lookups?.stored,
      own: [...data.portfolio, ...data.watchlist, ...deviceNames],
    });
    const named = answerRows(words, data, closeSetups, new Set(companies.map(({ symbol }) => symbol)));
    // What the reader was told in full, whatever of it the rows and the note now carry.
    const finalText = [named.said ?? named.text, ...(named.note ?? [])].join('\n\n');

    // The Listening layer captures the question on purpose; the run itself is already on record.
    if (authenticated && last?.role === 'user') recordQuestionSignal(last.content);

    // Persist this exchange for cross-session recall (opt-in + RLS enforced inside; best-effort).
    if (authenticated && last?.role === 'user') {
      void appendChatTurns([
        { role: 'user', content: last.content },
        { role: 'assistant', content: finalText },
      ]).catch(() => {});
    }

    const watching = new Set([...data.watchlist.map((row) => row.symbol), ...(soloContext?.watchlist ?? []).map((row) => row.symbol)]);
    // The confirm card carries its own name row (company and score): the same name is not shown
    // again as an answer row above it.
    const rows = action ? named.rows?.filter((row) => row.symbol !== action.symbol) : named.rows;
    const scoredCompanies = companies.flatMap(({ symbol, score }) => (typeof score === 'number' ? [{ symbol, score }] : []));
    return NextResponse.json({
      ok: true,
      // Beside a confirm card the words stay whole: its name has no row to carry what a list said.
      text: action ? (named.said ?? named.text) : named.text,
      ...(rows?.length ? { rows } : {}),
      ...(companies.length ? { companies } : {}),
      ...(named.note ? { note: named.note } : {}),
      ...(named.said && !action ? { said: named.said } : {}),
      ...(action ? {} : await answerChart(rows?.[0] ?? scoredCompanies[0])),
      ...(!action && research.length ? { research } : {}),
      ...next,
      // No Do step beside a card already on screen: one change offered at a time.
      ...codeSteps(named.rows ?? scoredCompanies, watching, Boolean(agentActions) && !action),
      action: action ? { ...action, ...(await cardName(action.symbol, data)) } : action,
      answeredBy: completion.via,
      // How it was made, for the fold under the answer: code's own account of what this request read.
      made: answerMade({
        scanned: data.signals.length,
        scanAge: ageWords(data.latestRun?.finishedAt, new Date()),
        book: bookGiven({
          device: soloContext ? { withheld: Boolean(soloContext.withheld) } : null,
          signedIn: authenticated,
          card: card ? { holdings: card.holdings, watch: card.follows.watch, goal: Boolean(card.goal) } : null,
          accountRead: data.mode === 'supabase' && !data.unavailable,
        }),
        research: research.map((entry) => entry.symbol),
        researchFailed: research.filter((entry) => entry.lines.some((line) => line.detail === NO_ACCOUNTS.failed || line.detail === NO_ACCOUNTS.pending)).map((entry) => entry.symbol),
        ...historyGiven(history),
        ...(lookups ? { lookups: { read: lookups.read, failed: lookups.failed } } : {}),
        recalled: recalled.length > 0,
        limits: Boolean(constraintsBlock),
        market: market.source === 'live',
        guides: Boolean(knowledgeBlock),
        funds: fundStatus,
        listings: ipoRead.source === 'unavailable' ? 'failed' : ipoRead.source === 'sample' ? 'none' : 'read',
        calendar: calendarRead.unavailable ? 'failed' : calendarRead.source === 'sample' ? 'none' : 'read',
        ...(economyPage(screen) ? { pageFigures: holdsEconomyFigures(screen, economyRead) } : {}),
        rows: (rows?.length ?? 0) + scoredCompanies.length,
      }),
      // Whether this answer had the economy page's figures, for Ask's source line.
      ...(economyPage(screen) ? { pageFigures: holdsEconomyFigures(screen, economyRead) } : {}),
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'lyra.ai_chat_unhandled',
        schemaVersion: 1,
        errorType: error instanceof Error ? error.name : 'UnknownError',
      }),
    );
    return NextResponse.json({ ok: false, reason: 'error' });
  }
}
