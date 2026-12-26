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
import { runTradeReadiness, type AiCreds } from '@/lib/ai/run-agent';
import { getDashboardData } from '@/lib/data';
import { orderPriceFrom } from '@/lib/mark-price';
import { moneyNamed } from '@/lib/money-named';
import { isKnown } from '@/lib/score-words';
import { recordFlag } from './notifications-store';
import { buildPaperOrderIntent } from './order-intent-builder';
import { shareOfAccount } from './paper-money';
import { PAPER_SETTINGS, checkPracticeBuy, readRoom, simulatePaperFill, snapshotOf, type BotRun } from './paper-fills';

export * from './paper-fills';

/**
 * PROPOSE: AI verdict -> deterministic intent -> risk gate -> report. Nothing executes here.
 * Returns research_only / blocked_missing_evidence when the agent declines, blocked_by_risk when the
 * risk engine blocks, or proposed (with requiresApproval) when it is a valid paper candidate.
 */
export async function proposeBotRun(params: { symbol: string; quantity: number; creds: AiCreds; owner: string | null; identity?: string; /** The reader's own stop, for the loss shown before they approve. It is not part of the order. */ stopPrice?: number }): Promise<BotRun> {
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
  // A share in a currency Lyra cannot name could never be counted in the account.
  if (tradingCurrency(signal.symbol) === null) {
    return {
      status: 'blocked_missing_evidence',
      verdict: { readiness: 'blocked_missing_evidence', reasons: [`${signal.symbol} trades in a currency Lyra can't name yet, so it can't go in the practice account.`], citations: [] },
    };
  }
  // The practice account is read before a model is asked: an order that cannot be checked is not worth its cost.
  const room = await readRoom(signal.symbol);
  if (typeof room === 'string') return { status: 'blocked_missing_evidence', verdict: { readiness: 'blocked_missing_evidence', reasons: [room], citations: [] } };
  const referencePrice = signal.close;
  const { stopPrice } = params;
  if (stopPrice !== undefined && stopPrice >= referencePrice) return { status: 'error', error: `Your stop needs to be below ${moneyNamed(referencePrice, tradingCurrency(signal.symbol))}, the price on Lyra's scan.` };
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

  const price = orderPriceFrom(data, signal.symbol);
  const fill = simulatePaperFill(intent, referencePrice, room.accountCurrency);
  const report = checkPracticeBuy(intent, fill, room);
  const each = { price: referencePrice, currency: fill.currency ?? null };
  // Worked out before the check answers: an order it stops still shows what was lost at the stop.
  const wrong = stopPrice === undefined ? {} : { ifWrong: { stopPrice, perShare: referencePrice - stopPrice, loss: Math.round(intent.quantity * (referencePrice - stopPrice) * 100) / 100, currency: fill.currency ?? null } };
  if (!report.passed) {
    recordFlag(params.owner, { kind: 'risk_blocked', symbol: params.symbol.toUpperCase(), message: `${params.symbol.toUpperCase()} blocked by the risk gate - not paper-eligible` });
    return { status: 'blocked_by_risk', verdict, intent: { ...intent, status: 'blocked' }, report, price, each, ...wrong };
  }
  recordFlag(params.owner, { kind: 'approval_pending', symbol: params.symbol.toUpperCase(), message: `${params.symbol.toUpperCase()} is paper-eligible - ${params.quantity} share order awaiting your approval` });
  const percent = shareOfAccount(room, intent.notionalValue);
  return {
    status: 'proposed',
    verdict,
    intent: { ...intent, status: report.requiresApproval ? 'pending_approval' : 'approved' },
    report,
    price,
    each,
    costs: { simulatedFee: fill.simulatedFee, currencyCost: fill.currencyCost, currency: fill.currency },
    ...wrong,
    ...(percent === null ? {} : { accountShare: { percent, limit: PAPER_SETTINGS.maxPositionPct } }),
    requiresApproval: report.requiresApproval,
  };
}
