/**
 * Paper-bot spine orchestration. Proves a future trading bot can exist SAFELY without building one.
 *
 *   signal -> trade_readiness verdict (AI explains) -> deterministic OrderIntent -> risk gate
 *          -> approval gate -> simulated paper fill -> (audit) .  No broker. No live path.
 *
 * The model only supplies a verdict + an explanation. Deterministic code builds the OrderIntent,
 * the EXISTING risk engine (runPreTradeChecks) gates it, and execution is a pure fee+slippage
 * simulation - re-validated at execution time so a condition change halts it. Paper-only is
 * structural: the risk engine refuses any non-paper mode and no broker adapter is wired.
 */
import { tradingCurrency } from '@/lib/fx';
import { moneyNamed, signedMoneyNamed } from '@/lib/money-named';
import { runTradeReadiness, type AiCreds } from '@/lib/ai/run-agent';
import { buildPaperOrderIntent } from './order-intent-builder';
import { runPreTradeChecks } from './risk-engine';
import { DEFAULT_TRADING_SETTINGS } from './types';
import type { OrderIntent, PreTradeContext, PreTradeReport, TradingSettings } from './types';
import { commissionFor, PAPER_SLIPPAGE_RATE } from '@/lib/edge/costs';
import { getDashboardData } from '@/lib/data';
import { markPrice } from '@/lib/mark-price';
import { changeText, isKnown, NO_SCORE_YET } from '@/lib/score-words';
import type { SignalRow } from '@/types/scanner';
import { recordPaperFill, closePaperPosition } from './paper-account-store';
import { recordFlag } from './notifications-store';
import { persistFillIfAuthed, persistCloseIfAuthed, getPaperAccountSummaryAuthAware, type SaveOutcome } from './paper-account-repo';
import { siteHasAccounts } from './site-accounts';

export type BotRunStatus =
  | 'research_only'
  | 'blocked_missing_evidence'
  | 'proposed'
  | 'blocked_by_risk'
  | 'paper_executed'
  | 'error';

export interface PaperFill {
  symbol: string;
  side: string;
  quantity: number;
  fillPrice: number;
  notional: number;
  simulatedFee: number;
  simulatedSlippage: number;
  fillTimestamp: string;
  sourceOrderIntentId: string;
  /** The currency every figure here is in: the share's own. Null when Lyra cannot name it. */
  currency?: 'USD' | 'AUD' | null;
}

export interface BotRun {
  status: BotRunStatus;
  verdict?: unknown;
  intent?: OrderIntent;
  report?: PreTradeReport;
  fill?: PaperFill;
  requiresApproval?: boolean;
  error?: string;
  /** Set when a signed-in reader's account did not keep the fill. */
  saved?: Exclude<SaveOutcome, 'saved'> | 'already_filled';
}

/**
 * The signal as the readiness prompt and the stored intent see it. A missing score or change is
 * written as words ("no score yet", "first scan"), never a bare null a model could read as 0.
 */
function snapshotOf(signal: SignalRow) {
  return {
    symbol: signal.symbol,
    score: isKnown(signal.score) ? signal.score : NO_SCORE_YET,
    scoreChange: changeText(signal.scoreDelta, signal.score),
    rsi: Math.round(signal.rsi),
    macdState: signal.macdState,
    status: signal.status,
    close: signal.close,
  };
}

/** Paper-only settings. tradingMode is approval_required (the risk engine refuses anything live). */
const PAPER_SETTINGS: TradingSettings = {
  ...DEFAULT_TRADING_SETTINGS,
  userId: 'local',
  tradingMode: 'approval_required',
  maxOrderNotional: 25000,
  maxPositionPct: 15,
  maxDailyLoss: 5000,
  requireManualApproval: true,
  allowedStrategies: ['lyra_paper_bot'],
};

function buildPaperContext(settings: TradingSettings, portfolioValue: number): PreTradeContext {
  return {
    settings,
    killSwitches: [],
    marketOpen: true,
    symbolTradable: true,
    quoteAgeSeconds: 5,
    maxQuoteAgeSeconds: 120,
    portfolioValue,
    currentPositionValue: 0,
    realisedDailyPnl: 0,
    portfolioDrawdownPct: 0,
    avgDailyDollarVolume: 5e8,
    minDollarVolume: 1e6,
    spreadPct: 0.03,
    maxSpreadPct: 0.5,
    earningsBlackout: false,
    newsRiskBlackout: false,
    openIntentKeys: [],
    // The paper simulator IS the execution venue, so the "broker" is connected for paper mode.
    // No live broker adapter exists; the risk engine's no_live_execution check still hard-blocks live.
    brokerConnected: true,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What a reader is told when their practice account did not keep the trade. Never "filled" or "closed". */
const FILL_NOT_KEPT: Record<Exclude<SaveOutcome, 'saved'> | 'already_filled', string> = {
  already_filled: 'This order was filled before, so nothing more was bought.',
  not_saved: 'Nothing was bought because Lyra could not save it, so try again.',
  unsure: 'Check your practice account before you try again, because Lyra cannot tell if this trade was saved.',
};
const CLOSE_NOT_KEPT: Record<Exclude<SaveOutcome, 'saved'>, string> = {
  not_saved: 'Nothing was sold because Lyra could not save it, so try again.',
  unsure: 'Check your practice account before you try again, because Lyra cannot tell if this sale was saved in full.',
};

/**
 * Pure deterministic paper fill: market fill at reference + slippage, plus commission. No broker.
 * Commission uses the realistic fixed-floor model (a $3 per-side floor), not a flat percentage, so
 * a small-account fill reflects the friction that actually dominates it - a $500 fill pays the floor,
 * not a trivial 0.05%. Slippage stays at the reference per-fill rate.
 */
export function simulatePaperFill(intent: OrderIntent, referencePrice: number): PaperFill {
  const dir = intent.side === 'buy' ? 1 : -1;
  const fillPrice = round2(referencePrice * (1 + dir * PAPER_SLIPPAGE_RATE));
  const notional = round2(fillPrice * intent.quantity);
  return {
    symbol: intent.symbol,
    side: intent.side,
    quantity: intent.quantity,
    fillPrice,
    notional,
    simulatedFee: commissionFor(notional),
    simulatedSlippage: round2(referencePrice * intent.quantity * PAPER_SLIPPAGE_RATE),
    fillTimestamp: new Date().toISOString(),
    sourceOrderIntentId: intent.id,
    currency: tradingCurrency(intent.symbol),
  };
}

export function requiresApproval(intent: OrderIntent, settings: TradingSettings = PAPER_SETTINGS): boolean {
  if (settings.requireManualApproval) return true;
  return intent.notionalValue > settings.maxOrderNotional * 0.5;
}

/**
 * PROPOSE: AI verdict -> deterministic intent -> risk gate -> report. Nothing executes here.
 * Returns research_only / blocked_missing_evidence when the agent declines, blocked_by_risk when the
 * risk engine blocks, or proposed (with requiresApproval) when it is a valid paper candidate.
 */
export async function proposeBotRun(params: { symbol: string; quantity: number; creds: AiCreds; owner: string | null; identity?: string }): Promise<BotRun> {
  const data = await getDashboardData();
  const signal = data.signals.find((s) => s.symbol === params.symbol.toUpperCase());
  if (!signal) return { status: 'error', error: 'unknown_symbol' };

  // No score means no evidence to judge: decided in code, before any model is asked.
  if (!isKnown(signal.score)) {
    return {
      status: 'blocked_missing_evidence',
      verdict: { readiness: 'blocked_missing_evidence', reasons: [`${signal.symbol} has no score yet, so there is nothing to judge readiness on.`], citations: [] },
    };
  }
  // The account is kept in US dollars. A share Lyra cannot turn into them could not be counted in it.
  if (tradingCurrency(signal.symbol) === null) {
    return {
      status: 'blocked_missing_evidence',
      verdict: { readiness: 'blocked_missing_evidence', reasons: [`${signal.symbol} trades in a currency Lyra can't turn into US dollars yet, so it can't go in the practice account.`], citations: [] },
    };
  }
  const referencePrice = signal.close;
  const signalSnapshot = snapshotOf(signal);

  const verdictRun = await runTradeReadiness({ symbol: params.symbol, signalSnapshot, creds: params.creds, ...(params.identity ? { identity: params.identity } : {}) });
  if (!verdictRun.ok) return { status: 'error', error: verdictRun.error };
  const verdict = verdictRun.result as { readiness?: string; reasons?: string[]; citations?: string[] };
  if (verdict.readiness !== 'paper_trade_eligible') {
    return { status: verdict.readiness === 'blocked_missing_evidence' ? 'blocked_missing_evidence' : 'research_only', verdict };
  }

  // Deterministic intent - AI is NOT in this path. Entry candidate = buy.
  const intent = buildPaperOrderIntent({
    userId: 'local',
    symbol: params.symbol,
    side: 'buy',
    quantity: params.quantity,
    referencePrice,
    signalSnapshot,
    evidenceRefs: verdictRun.evidenceIds,
    aiExplanation: (verdict.reasons ?? []).join(' '),
  });

  const portfolioValue = data.portfolio.reduce((sum, h) => sum + h.marketValue, 0) || 100000;
  const report = runPreTradeChecks(intent, buildPaperContext(PAPER_SETTINGS, portfolioValue));
  if (!report.passed) {
    recordFlag(params.owner, { kind: 'risk_blocked', symbol: params.symbol.toUpperCase(), message: `${params.symbol.toUpperCase()} blocked by the risk gate - not paper-eligible` });
    return { status: 'blocked_by_risk', verdict, intent: { ...intent, status: 'blocked' }, report };
  }
  recordFlag(params.owner, { kind: 'approval_pending', symbol: params.symbol.toUpperCase(), message: `${params.symbol.toUpperCase()} is paper-eligible - ${params.quantity} share order awaiting your approval` });
  return {
    status: 'proposed',
    verdict,
    intent: { ...intent, status: report.requiresApproval ? 'pending_approval' : 'approved' },
    report,
    requiresApproval: report.requiresApproval,
  };
}

/**
 * EXECUTE: re-run the risk gate at execution time (a passed proposal can be blocked if conditions
 * changed), then simulate the paper fill. Only an already-approved intent should reach here.
 */
export async function executeBotRun(intent: OrderIntent, owner: string | null): Promise<BotRun> {
  const data = await getDashboardData();
  const signal = data.signals.find((s) => s.symbol === intent.symbol);
  const referencePrice = signal?.close ?? intent.notionalValue / Math.max(1, intent.quantity);
  const portfolioValue = data.portfolio.reduce((sum, h) => sum + h.marketValue, 0) || 100000;

  const report = runPreTradeChecks(intent, buildPaperContext(PAPER_SETTINGS, portfolioValue));
  if (!report.passed) return { status: 'blocked_by_risk', intent: { ...intent, status: 'blocked' }, report };

  const fill = simulatePaperFill(intent, referencePrice);
  // Saved first: a signed-in reader is told it filled only when their account kept it. With no account
  // to save to (false) it is kept for the session, and the page says so before the tap.
  const kept = await persistFillIfAuthed(fill, intent);
  if (kept && kept !== 'saved') return { status: 'error', error: FILL_NOT_KEPT[kept], saved: kept };
  // Signed in when the request began, and not when it came to save: nothing was kept, so it is not filled.
  if (!kept && siteHasAccounts() && owner !== null) return { status: 'error', error: FILL_NOT_KEPT.not_saved, saved: 'not_saved' };
  // The session store is shared by everyone on this server, so it is only for a site with no accounts.
  if (!kept && !siteHasAccounts()) recordPaperFill({ symbol: fill.symbol, side: fill.side, quantity: fill.quantity, fillPrice: fill.fillPrice, simulatedFee: fill.simulatedFee });
  recordFlag(owner, { kind: 'fill', symbol: fill.symbol, message: `Paper filled ${fill.side.toUpperCase()} ${fill.quantity} ${fill.symbol} @ ${moneyNamed(fill.fillPrice, fill.currency)} (notional ${moneyNamed(fill.notional, fill.currency)})` });
  return { status: 'paper_executed', intent: { ...intent, status: 'paper_executed' }, report, fill };
}

export interface CloseRun {
  status: 'closed' | 'no_position' | 'blocked_by_risk' | 'error';
  symbol?: string;
  fill?: PaperFill;
  realisedPnl?: number;
  report?: PreTradeReport;
  /** Each sentence is on its own line. */
  error?: string;
}

/**
 * CLOSE a full position at the market (a risk-reducing sell). One step: the explicit command/click IS
 * the approval. Re-runs the risk gate, simulates the sell fill, books realised P/L (in-memory + durable),
 * and removes the position. Returns no_position when there is nothing to close.
 */
export async function runClose(symbol: string, owner: string | null): Promise<CloseRun> {
  const sym = symbol.toUpperCase();
  const data = await getDashboardData();
  const summary = await getPaperAccountSummaryAuthAware();
  // Signed in when the request began and not now: their account was not read, which is not "no position".
  if (!summary || (summary.signedOut && owner !== null)) return { status: 'error', symbol: sym, error: 'Nothing was sold because Lyra could not read your practice account, so try again.' };
  const pos = summary.positions.find((p) => p.symbol === sym);
  if (!pos || pos.quantity <= 0) return { status: 'no_position', symbol: sym };

  const signal = data.signals.find((s) => s.symbol === sym);
  // A sale at the price paid would be kept as a trade that broke even, which nobody measured. A sample price is not a price.
  const referencePrice = markPrice(signal);
  if (!referencePrice) return { status: 'error', symbol: sym, error: "Lyra has no price for this share right now, so it can't be sold yet.\nYour holding is unchanged." };
  const intent = buildPaperOrderIntent({
    userId: 'local',
    symbol: sym,
    side: 'sell',
    quantity: pos.quantity,
    referencePrice,
    signalSnapshot: signal ? snapshotOf(signal) : { symbol: sym },
    evidenceRefs: [],
    aiExplanation: 'Manual position close',
  });

  const portfolioValue = data.portfolio.reduce((s, h) => s + h.marketValue, 0) || 100000;
  const report = runPreTradeChecks(intent, buildPaperContext(PAPER_SETTINGS, portfolioValue));
  if (!report.passed) return { status: 'blocked_by_risk', symbol: sym, report };

  const simulated = simulatePaperFill(intent, referencePrice);
  const kept = await persistCloseIfAuthed(sym, simulated.fillPrice, simulated.simulatedFee); // durable if authed
  if (typeof kept === 'string') return { status: 'error', symbol: sym, error: CLOSE_NOT_KEPT[kept] };
  if (!kept && siteHasAccounts()) return { status: 'error', symbol: sym, error: CLOSE_NOT_KEPT.not_saved };
  // The price the account kept, which is an earlier one when this finished an earlier close.
  const fill = kept ? { ...simulated, fillPrice: kept.exitPrice, notional: round2(kept.exitPrice * simulated.quantity) } : simulated;
  // The figure comes from the reader's own saved trades; the session store only on a site with no accounts.
  const realisedPnl = kept ? kept.realisedPnl : closePaperPosition(sym, fill.fillPrice, fill.simulatedFee)?.realisedPnl;
  recordFlag(owner, {
    kind: 'fill',
    symbol: sym,
    message: `Paper closed ${pos.quantity} ${sym} @ ${moneyNamed(fill.fillPrice, fill.currency)} · realised ${realisedPnl !== undefined ? signedMoneyNamed(realisedPnl, fill.currency) : 'n/a'}`,
  });
  return { status: 'closed', symbol: sym, fill, realisedPnl, report };
}
