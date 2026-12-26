/**
 * A pretend order from its checks to its fill and its sale. No model is asked here, and nothing this file
 * imports can ask one, so a route that uses only this file cannot either (paper-try.ts, the two-tap path).
 * The step that does ask a model is paper-bot.ts. No broker and no live path: the risk engine refuses any
 * mode but paper, and a fill is worked out from a price.
 */
import type { PaperIdea } from './paper-idea';
import { tradingCurrency } from '@/lib/fx';
import { moneyNamed } from '@/lib/money-named';
import { buildPaperOrderIntent } from './order-intent-builder';
import { runPreTradeChecks } from './risk-engine';
import { DEFAULT_TRADING_SETTINGS } from './types';
import type { OrderIntent, PreTradeCheck, PreTradeContext, PreTradeReport, TradingSettings } from './types';
import { commissionFor, PAPER_SLIPPAGE_RATE } from '@/lib/edge/costs';
import { getDashboardData } from '@/lib/data';
import { markPrice, orderPriceFrom, type OrderPriceFrom } from '@/lib/mark-price';
import { priceDayOf } from '@/lib/price-as-of';
import { changeText, isKnown, NO_SCORE_YET } from '@/lib/score-words';
import type { SignalRow } from '@/types/scanner';
import { recordPaperFill, closePaperPosition } from './paper-account-store';
import { recordFlag } from './notifications-store';
import { persistFillIfAuthed, persistCloseIfAuthed, getPaperAccountSummaryAuthAware, type FillRefused, type SaveOutcome } from './paper-account-repo';
import { costIn, currencyCostOn, isOverCash, practiceRoom, type BeforeCurrencyCost, type PracticeRoom } from './paper-money';
import { siteHasAccounts } from './site-accounts';
import { realisedWords } from './no-total-words';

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
  /** Brokerage only. */
  simulatedFee: number;
  /** What changing money costs on this side. 0: the share is in the account's currency. Null: Lyra can't tell, so none is charged. */
  currencyCost: number | null;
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
  /** What a proposed order would cost on top of the shares, in the share's own currency. Shown before it is approved. */
  costs?: Pick<PaperFill, 'simulatedFee' | 'currencyCost' | 'currency'>;
  /** What one share costs on the scan, which the order was worked out from. */
  each?: { price: number; currency: 'USD' | 'AUD' | null };
  /** Where the price the order or the fill was worked out from came from. Absent when the scan no longer has the name. */
  price?: OrderPriceFrom;
  /** The reader's own stop, and shares times the gap down to it, in the share's own currency. Absent when they set none. */
  ifWrong?: { stopPrice: number; perShare: number; loss: number; currency: 'USD' | 'AUD' | null };
  /** How much of the practice account the share would be after the order, and the limit for one share, in percent. */
  accountShare?: { percent: number; limit: number };
  requiresApproval?: boolean;
  error?: string;
  /** Set when a signed-in reader's account did not keep the fill. */
  saved?: Exclude<SaveOutcome, 'saved'> | 'already_filled' | FillRefused;
}

/**
 * The signal as the readiness prompt and the stored intent see it. A missing score or change is
 * written as words ("no score yet", "first scan"), never a bare null a model could read as 0.
 */
export function snapshotOf(signal: SignalRow) {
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
export const PAPER_SETTINGS: TradingSettings = {
  ...DEFAULT_TRADING_SETTINGS,
  userId: 'local',
  tradingMode: 'approval_required',
  maxOrderNotional: 25000,
  maxPositionPct: 15,
  maxDailyLoss: 5000,
  requireManualApproval: true,
  allowedStrategies: ['lyra_paper_bot'],
};

export function buildPaperContext(settings: TradingSettings, portfolioValue: number, currentPositionValue = 0): PreTradeContext {
  return {
    settings,
    killSwitches: [],
    marketOpen: true,
    symbolTradable: true,
    quoteAgeSeconds: 5,
    maxQuoteAgeSeconds: 120,
    portfolioValue,
    currentPositionValue,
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
const FILL_NOT_KEPT: Record<Exclude<SaveOutcome, 'saved'> | 'already_filled' | FillRefused, string> = {
  no_currency: "Nothing was bought because your currency isn't set, so set it in Your money first.",
  over_cash: 'Nothing was bought because it costs more than your practice cash, with the fee and any currency cost.',
  no_rate: 'Nothing was bought because Lyra has no exchange rate for it right now, so try again.',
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
 * not a trivial 0.05%. Slippage stays at the reference per-fill rate. `accountCurrency` is the currency the
 * practice account is kept in, or null when it names none.
 */
export function simulatePaperFill(intent: OrderIntent, referencePrice: number, accountCurrency: string | null): PaperFill {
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
    currencyCost: currencyCostOn(notional, intent.symbol, accountCurrency),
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
 * No rate Lyra can use: none from the last week (an older one is refused, src/lib/fx.ts), or the read of it failed just
 * now. The words are true of both, so one bad moment at the source is never told as a week without a rate.
 */
export const NO_RATE = 'Lyra has no exchange rate it can use right now, so try again.';

/** Their practice account waits for a currency. The sheet knows these words, and links to where it is set. */
export const NO_CURRENCY = "Your currency isn't set, so set it in Your money first.";

/** What the reader's practice account has for this share, or why it cannot be told. */
export async function readRoom(symbol: string): Promise<PracticeRoom | string> {
  const account = await getPaperAccountSummaryAuthAware();
  if (!account) return 'Lyra could not read your practice account, so try again.';
  if (account.needsCurrency) return NO_CURRENCY;
  return (await practiceRoom(account, symbol)) ?? NO_RATE;
}

const recount = (report: PreTradeReport, checks: PreTradeCheck[]): PreTradeReport => {
  const failed = (severity: PreTradeCheck['severity']) => checks.filter((check) => !check.passed && check.severity === severity);
  return { ...report, checks, blocking: failed('blocking'), warnings: failed('warning'), passed: failed('blocking').length === 0 };
};

/**
 * The engine names each check by its passing words, so an order over the limit for one would be stopped with "within
 * limit". Here it says what is wrong, with both amounts in the order's own currency.
 */
function sayOverLimit(check: PreTradeCheck, intent: OrderIntent): PreTradeCheck {
  if (check.id !== 'max_order_notional' || !(intent.notionalValue > PAPER_SETTINGS.maxOrderNotional)) return check;
  const currency = tradingCurrency(intent.symbol);
  return { ...check, label: 'More than one practice order can be', detail: `It comes to ${moneyNamed(intent.notionalValue, currency)}, and the limit for one order is ${moneyNamed(PAPER_SETTINGS.maxOrderNotional, currency)}.` };
}

/**
 * The checks on a pretend buy. The risk engine runs unchanged, over the practice account and never the
 * reader's real holdings. Two things differ from an order with real money behind it: a large position is a
 * warning, and a buy the account has no cash for is refused.
 */
export function checkPracticeBuy(intent: OrderIntent, fill: PaperFill, room: PracticeRoom): PreTradeReport {
  const report = runPreTradeChecks(intent, buildPaperContext(PAPER_SETTINGS, room.equity / room.perUnit, room.held / room.perUnit));
  const share = room.equity > 0 ? ((room.held + intent.notionalValue * room.perUnit) / room.equity) * 100 : 100;
  const checks = report.checks.map((check): PreTradeCheck =>
    check.id !== 'max_position_pct' ? sayOverLimit(check, intent)
    : check.passed ? { ...check, severity: 'warning' }
    : { ...check, severity: 'warning', label: 'Large for your practice account', detail: `at ${Math.round(share)}% of it, above the ${PAPER_SETTINGS.maxPositionPct}% limit for one share.` });
  const over = isOverCash(room, fill);
  checks.push({
    id: 'practice_cash',
    label: over ? 'More than your practice cash' : 'Within your practice cash',
    passed: !over,
    severity: 'blocking',
    detail: `It costs ${moneyNamed(costIn(room, fill), room.currency)} with ${fill.currencyCost ? 'the fee and currency cost' : 'the fee'}, and you have ${moneyNamed(room.cash, room.currency)}.`,
  });
  return recount(report, checks);
}

/**
 * A sale closes the whole position and only lowers risk, so the limit on an order's size does not apply: a
 * holding that grew past it could never be sold. Every other check still runs, and a sale worth nothing is refused.
 */
function checkSale(intent: OrderIntent, portfolioValue: number): PreTradeReport {
  const report = runPreTradeChecks(intent, buildPaperContext(PAPER_SETTINGS, portfolioValue));
  return recount(report, report.checks.filter((check) => check.id !== 'max_order_notional' || !(intent.notionalValue > 0)));
}

/** The order was checked against the practice account when it was proposed, and its cash is checked again at the save. */
function checkAtFill(intent: OrderIntent): PreTradeReport {
  const report = runPreTradeChecks(intent, buildPaperContext(PAPER_SETTINGS, intent.notionalValue));
  return recount(report, report.checks.filter((check) => check.id !== 'max_position_pct').map((check) => sayOverLimit(check, intent)));
}

/**
 * EXECUTE: re-run the risk gate at execution time (a passed proposal can be blocked if conditions
 * changed), then simulate the paper fill. Only an already-approved intent should reach here.
 *
 * `checkedPrice` is the scan's price the order was just built from. The fill is then at that price, and the scan is not
 * read again: a second reading can hold a newer price than the day, the score and the checks kept with the trade.
 */
export async function executeBotRun(intent: OrderIntent, owner: string | null, idea?: PaperIdea, checkedPrice?: number): Promise<BotRun> {
  const data = checkedPrice === undefined ? await getDashboardData() : null;
  const signal = data?.signals.find((s) => s.symbol === intent.symbol);
  const referencePrice = checkedPrice ?? signal?.close ?? intent.notionalValue / Math.max(1, intent.quantity);

  const report = checkAtFill(intent);
  if (!report.passed) return { status: 'blocked_by_risk', intent: { ...intent, status: 'blocked' }, report };

  // The account's currency is read where the trade is saved, so the cost is added there and comes back with it.
  const simulatedBuy = simulatePaperFill(intent, referencePrice, null);
  // Saved first: a signed-in reader is told it filled only when their account kept it. With no account
  // to save to (false) it is kept for the session, and the page says so before the tap.
  const kept = await persistFillIfAuthed(simulatedBuy, intent, idea);
  if (typeof kept === 'string') return { status: 'error', error: FILL_NOT_KEPT[kept], saved: kept };
  // Signed in when the request began, and not when it came to save: nothing was kept, so it is not filled.
  // An idea only ever comes from someone signed in, whose alerts are off, so there `owner` is null.
  if (!kept && siteHasAccounts() && (owner !== null || idea)) return { status: 'error', error: FILL_NOT_KEPT.not_saved, saved: 'not_saved' };
  const fill = kept ? kept.fill : simulatedBuy;
  // The session store is shared by everyone on this server, so it is only for a site with no accounts.
  if (!kept && !siteHasAccounts()) recordPaperFill({ symbol: fill.symbol, side: fill.side, quantity: fill.quantity, fillPrice: fill.fillPrice, simulatedFee: fill.simulatedFee });
  recordFlag(owner, { kind: 'fill', symbol: fill.symbol, message: `Paper filled ${fill.side.toUpperCase()} ${fill.quantity} ${fill.symbol} @ ${moneyNamed(fill.fillPrice, fill.currency)} (notional ${moneyNamed(fill.notional, fill.currency)})` });
  return { status: 'paper_executed', intent: { ...intent, status: 'paper_executed' }, report, fill, ...(data && signal ? { price: orderPriceFrom(data, intent.symbol) } : {}) };
}

export interface CloseRun {
  status: 'closed' | 'no_position' | 'blocked_by_risk' | 'error';
  symbol?: string;
  fill?: PaperFill;
  /** Null: the sale is kept, and what it made is not known, as the share's splits could not be read. */
  realisedPnl?: number | null;
  /** Set when shares in this sale were bought before practice trades paid the currency cost: they add none. */
  beforeCurrencyCost?: BeforeCurrencyCost;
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
  const summary = await getPaperAccountSummaryAuthAware(sym);
  // Signed in when the request began and not now: their account was not read, which is not "no position".
  if (!summary || (summary.signedOut && owner !== null)) return { status: 'error', symbol: sym, error: 'Nothing was sold because Lyra could not read your practice account, so try again.' };
  const pos = summary.positions.find((p) => p.symbol === sym);
  if (!pos || pos.quantity <= 0) return { status: 'no_position', symbol: sym };

  const signal = data.signals.find((s) => s.symbol === sym);
  // A sale at the price paid would be kept as a trade that broke even, which nobody measured. A sample price is not a price.
  const referencePrice = markPrice(signal);
  if (!signal || !referencePrice) return { status: 'error', symbol: sym, error: "Lyra has no price for this share right now, so it can't be sold yet.\nYour holding is unchanged." };
  const intent = buildPaperOrderIntent({
    userId: 'local',
    symbol: sym,
    side: 'sell',
    quantity: pos.quantity,
    referencePrice,
    signalSnapshot: snapshotOf(signal),
    evidenceRefs: [],
    aiExplanation: 'Manual position close',
  });

  const portfolioValue = data.portfolio.reduce((s, h) => s + h.marketValue, 0) || 100000;
  const report = checkSale(intent, portfolioValue);
  if (!report.passed) return { status: 'blocked_by_risk', symbol: sym, report };

  const simulated = simulatePaperFill(intent, referencePrice, summary.currency ?? null);
  const kept = await persistCloseIfAuthed(sym, simulated.fillPrice, simulated.simulatedFee, priceDayOf(signal)); // durable if authed
  if (typeof kept === 'string') return { status: 'error', symbol: sym, error: CLOSE_NOT_KEPT[kept] };
  if (!kept && siteHasAccounts()) return { status: 'error', symbol: sym, error: CLOSE_NOT_KEPT.not_saved };
  // The price the account kept, which is an earlier one when this finished an earlier close.
  const fill = kept ? { ...simulated, fillPrice: kept.exitPrice, notional: round2(kept.exitPrice * simulated.quantity), currencyCost: kept.currencyCost } : simulated;
  // The figure comes from the reader's own saved trades; the session store only on a site with no accounts.
  const realisedPnl = kept ? kept.realisedPnl : closePaperPosition(sym, fill.fillPrice, fill.simulatedFee)?.realisedPnl;
  recordFlag(owner, {
    kind: 'fill',
    symbol: sym,
    message: `Paper closed ${pos.quantity} ${sym} @ ${moneyNamed(fill.fillPrice, fill.currency)} · realised ${realisedWords(realisedPnl, fill.currency)}`,
  });
  return { status: 'closed', symbol: sym, fill, realisedPnl, report, ...(kept && kept.beforeCurrencyCost ? { beforeCurrencyCost: kept.beforeCurrencyCost } : {}) };
}
