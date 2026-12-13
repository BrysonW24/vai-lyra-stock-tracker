import { NextRequest, NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { type AiProvider } from '@/lib/ai/gateway';
import { cleanScreen, removeRealTimeClaims, scanBasisSentence } from '@/lib/ai/scan-basis';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { askModel } from '@/lib/ai/model';
import { finishChatReply } from '@/lib/ai/chat-reply';
import { cardOwnsBook, DEFAULT_ZONE, loadReaderCard, renderContextCard, withoutSplitDoubt } from '@/lib/ai/card-grounding';
import { asksAboutHistory, loadReaderHistory } from '@/lib/ai/reader-history';
import { CHAT_ANSWER, readerSymbols, type ChatTurn } from '@/lib/ai/prompts/chat';
import { withoutTradeTurns } from '@/lib/ai/trade-turns';
import { figuresOnlyAnswer } from '@/lib/ai/figures-answer';
import { explicitlyAsked, isOfferable, offerText } from '@/lib/ai/action-offer';
import { adviceRefusal, asksForAdvice } from '@/lib/ai/advice-question';
import { buildDailyBrief } from '@/lib/daily-brief';
import { getDashboardData } from '@/lib/data';
import { getMarketContextLive } from '@/lib/market-context-live';
import {
  buildGrounding,
  buildSoloDeviceGrounding,
  type ChatProfile,
  type SoloDeviceContext,
} from '@/lib/ai/chat-context';
import { buildHybridKnowledgeBlock } from '@/lib/knowledge/hybrid';
import { getUserConstraints, buildConstraintsBlock } from '@/lib/ai/user-context';
import { toneFor } from '@/lib/ai/system-prompt';
import { recordAiRun, hashInput } from '@/lib/ai/audit';
import { recordQuestionSignal } from '@/lib/ai/question-signals';
import { resolveAiCredentials } from '@/lib/ai/credentials';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { parseTradeLogIntent, detectSellLogIntent, detectPriceWithoutAmount } from '@/lib/trading/trade-intent';
import { lookupMarketQuote } from '@/lib/market/quote';
import { loadRecentChatTurns, appendChatTurns } from '@/lib/twin/chat-memory';
import { soloCloseSetups } from '@/lib/updates/solo-read';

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
    : n.toLocaleString('en-US', { style: 'currency', currency, maximumFractionDigits: digits });

const SYMBOL_RE = /^[A-Z0-9.-]{1,12}$/;
const SOLO_CURRENCIES = new Set(['AUD', 'USD', 'GBP', 'EUR', 'CAD', 'NZD']);

function boundedNumber(value: unknown, min: number, max: number): number | undefined {
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : undefined;
}

/** Treat browser-local context as hostile request input: whitelist fields, cap rows and ranges. */
function sanitiseSoloContext(input: unknown): SoloDeviceContext | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  // The reader kept their book on the device for this question: nothing else in the object is read.
  if (raw.withheld === true) return { withheld: true, holdings: [], watchlist: [] };
  const holdings = Array.isArray(raw.holdings)
    ? raw.holdings
        .slice(0, 30)
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const row = item as Record<string, unknown>;
          const symbol = String(row.symbol ?? '').toUpperCase().trim();
          const quantity = boundedNumber(row.quantity, 0.000001, 1_000_000_000);
          const averageBuyPrice = boundedNumber(row.averageBuyPrice, 0, 100_000_000);
          return SYMBOL_RE.test(symbol) && quantity !== undefined && averageBuyPrice !== undefined
            ? { symbol, quantity, averageBuyPrice, ...(row.split === 'unchecked' || row.split === 'unclear' ? { split: row.split } : {}) }
            : null;
        })
        .filter((item): item is SoloDeviceContext['holdings'][number] => item !== null)
    : [];
  const watchlist = Array.isArray(raw.watchlist)
    ? raw.watchlist
        .slice(0, 30)
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const row = item as Record<string, unknown>;
          const symbol = String(row.symbol ?? '').toUpperCase().trim();
          const targetBuyPrice = boundedNumber(row.targetBuyPrice, 0.000001, 100_000_000);
          const level = row.level === 'adjusted' || row.level === 'before_split' || row.level === 'unavailable' ? row.level : null;
          return SYMBOL_RE.test(symbol) ? { symbol, ...(targetBuyPrice ? { targetBuyPrice } : {}), ...(level ? { level } : {}) } : null;
        })
        .filter((item): item is SoloDeviceContext['watchlist'][number] => item !== null)
    : [];

  let capital: SoloDeviceContext['capital'];
  if (raw.capital && typeof raw.capital === 'object') {
    const source = raw.capital as Record<string, unknown>;
    const currency = String(source.baseCurrency ?? '').toUpperCase().trim();
    const primaryOutcome = String(source.primaryOutcome ?? '').trim().slice(0, 80);
    capital = {
      ...(SOLO_CURRENCIES.has(currency) ? { baseCurrency: currency } : {}),
      ...(boundedNumber(source.cashAvailable, 0, 1_000_000_000_000) !== undefined
        ? { cashAvailable: boundedNumber(source.cashAvailable, 0, 1_000_000_000_000) }
        : {}),
      ...(boundedNumber(source.monthlyContribution, 0, 1_000_000_000) !== undefined
        ? { monthlyContribution: boundedNumber(source.monthlyContribution, 0, 1_000_000_000) }
        : {}),
      ...(boundedNumber(source.maxPositionSizePct, 0, 100) !== undefined
        ? { maxPositionSizePct: boundedNumber(source.maxPositionSizePct, 0, 100) }
        : {}),
      ...(primaryOutcome ? { primaryOutcome } : {}),
    };
  }

  return { holdings, watchlist, ...(capital ? { capital } : {}) };
}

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

    // Advice is refused in code, before any model: one plain answer, the same on every deploy.
    if (last?.role === 'user' && asksForAdvice(last.content) && !parseTradeLogIntent(last.content, { readerZone: body.timezone, held: (soloContext?.holdings ?? []).map((holding) => holding.symbol) })) {
      if (authenticated) recordQuestionSignal(last.content);
      return NextResponse.json({ ok: true, ...adviceRefusal(last.content, Boolean(soloContext?.withheld)) });
    }

    const figuresReply = (data: Awaited<ReturnType<typeof getDashboardData>>, market: Awaited<ReturnType<typeof getMarketContextLive>> | null, usedUp = false) => {
      const ownSymbols = [...data.portfolio.map((holding) => holding.symbol), ...(soloContext?.holdings ?? []).map((holding) => holding.symbol)];
      const question = last?.role === 'user' ? last.content : '';
      return NextResponse.json({
        ok: true,
        // The brief leans on the market backdrop: with no live capture it is sample data, and sample
        // data is never printed as today's figures.
        text: figuresOnlyAnswer(
          question,
          data,
          market?.source === 'live' ? buildDailyBrief(data, market) : null,
          ownSymbols,
          usedUp ? 'used_up' : creds.source === 'none' ? 'not_configured' : 'unavailable',
        ),
        suggestions: [],
        figuresOnly: true,
      });
    };

    if (creds.source === 'none') {
      const data = await getDashboardData();
      if (data.unavailable || data.mode === 'demo') return NextResponse.json({ ok: false, reason: 'provider_unavailable' });
      return figuresReply(data, null);
    }

    const explicitTrade = last?.role === 'user' ? parseTradeLogIntent(last.content, { readerZone: body.timezone, held: (soloContext?.holdings ?? []).map((holding) => holding.symbol) }) : null;

    // A request to LOG a sell is not supported yet - reply honestly instead of letting it fall
    // through to a generic LLM answer (a question like "should I sell NVDA?" is
    // not caught here: it was refused above).
    if (!explicitTrade && last?.role === 'user' && detectSellLogIntent(last.content)) {
      // Raw question signals are an account product-learning feature, never Solo telemetry.
      if (authenticated) recordQuestionSignal(last.content);
      return NextResponse.json({
        ok: true,
        text: "I can't log a sell yet - right now I only log buys. You can adjust or remove the holding directly in your Portfolio and I'll keep tracking it. (Sell logging is on the roadmap.)",
        suggestions: ['Show my portfolio risk', 'What does my book look like now?', 'Which of my holdings has the weakest setup?'],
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
      const cash = userConstraints?.cashAvailable ?? soloContext?.capital?.cashAvailable ?? null;
      const baseCurrency = (
        userConstraints?.baseCurrency ||
        soloContext?.capital?.baseCurrency ||
        'USD'
      ).toUpperCase();
      const tradeCurrency = (quote?.currency || 'USD').toUpperCase();
      const price = quote && quote.valid && quote.price && quote.price > 0 ? quote.price : null;

      const onDevice = !(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
      const crossCurrency = Boolean(price) && tradeCurrency !== baseCurrency;
      // Cross-currency guard mirrors log_buy_trade: cash is held in one base currency, so a trade
      // priced in another (e.g. a .AX name in AUD) cannot be logged yet. Decline honestly here so we
      // never present a confirm card that the server would only reject.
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
      // Across currencies the amount is in the share's own money and nothing converts it, so no
      // cash-after figure is given. The device log still takes the number off the saved cash, and
      // refuses a number bigger than it, so chat says that before a card that would fail.
      const amountCurrency = crossCurrency ? tradeCurrency : baseCurrency;
      const estCashAfter = typeof cash === 'number' && !crossCurrency ? Math.round((cash - explicitTrade.notional) * 100) / 100 : undefined;
      const overCash = typeof cash === 'number' && !crossCurrency && explicitTrade.notional > cash;
      const shortAcross = typeof cash === 'number' && crossCurrency && explicitTrade.notional + (typed?.typedFee ?? 0) > cash;
      const cashNote = !crossCurrency || typeof cash !== 'number'
        ? ''
        : shortAcross
          ? ` It will not record yet: ${money(explicitTrade.notional + (typed?.typedFee ?? 0), tradeCurrency)} is a bigger number than the ${money(cash, baseCurrency)} ${baseCurrency} cash saved here, and Lyra does not convert currencies. Update your cash first.`
          : ` Your cash here is in ${baseCurrency} and Lyra does not convert currencies: the same number comes off it.`;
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
    // Signed in: the same card a message is written from. A device-held book is its own authority.
    const card = authenticated && !soloContext ? await loadReaderCard() : null;
    const constraintsBlock = constraints ? buildConstraintsBlock(constraints, Boolean(card?.goal)) : '';
    const soloMode = !(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    // Solo's Updates lists the strong setups of every listed name at the last close; the chat answers from that list.
    const closeSetups = soloMode ? await soloCloseSetups() : null;
    const completion = await askModel(
      CHAT_ANSWER,
      {
        conversation: [...recalled, ...screenedTurns],
        actionsEnabled: Boolean(agentActions),
        tone: toneFor(profileForTone),
        limits: constraintsBlock,
        dashboard: buildGrounding(withoutSplitDoubt(data, card), new Date(), market, { cardOwnsBook: cardOwnsBook(card), screen, timeZone: readerZone, soloMode, closeSetups }),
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

    if (!completion.ok) {
      const { action, suggestions } = completion.value ?? { action: null, suggestions: [] };
      // The model's wording was stopped, but the reader asked for this action in so many words:
      // offer it in the app's own words rather than leave them with a refusal. Only ever a
      // watchlist or portfolio entry - a buy the model proposed, with an amount the model chose,
      // is never offered after its advice was stopped.
      if (action && isOfferable(action) && last?.role === 'user' && explicitlyAsked(last.content, action)) {
        return NextResponse.json({ ok: true, text: offerText(action), suggestions: [], action, answeredBy: completion.via });
      }
      return NextResponse.json({
        ok: true,
        text: 'I drafted an answer that tripped Lyra\'s research-only guardrails (an ungrounded figure or advice-style wording), so I stopped it. Ask me to explain the data behind your question and I\'ll ground every number in the latest scan.',
        suggestions,
      });
    }
    const { action } = completion.value;
    // Last line of defence on every provider path: if a follow-up marker is still in the text, it is
    // moved into the chips and never shown. Chips never name a ticker the reader did not mention or hold.
    const finished = finishChatReply(completion.value.text, completion.value.suggestions, readerSymbols({ conversation: messages, deviceBook: soloGrounding, card: card ? renderContextCard(card, readerZone) : '' }));
    // The data is an hourly scan on daily bars, never real-time: a sentence that says otherwise is replaced by the true basis.
    const finalText = removeRealTimeClaims(finished.text, scanBasisSentence(data.latestRun?.finishedAt, new Date())).text;
    const suggestions = finished.suggestions;

    // The Listening layer captures the question on purpose; the run itself is already on record.
    if (authenticated && last?.role === 'user') recordQuestionSignal(last.content);

    // Persist this exchange for cross-session recall (opt-in + RLS enforced inside; best-effort).
    if (authenticated && last?.role === 'user') {
      void appendChatTurns([
        { role: 'user', content: last.content },
        { role: 'assistant', content: finalText },
      ]).catch(() => {});
    }

    return NextResponse.json({ ok: true, text: finalText, suggestions, action, answeredBy: completion.via });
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
