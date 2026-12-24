/**
 * Try an idea with pretend money, in two taps. The first builds the order and checks it. The second fills
 * it on paper and keeps the idea with it. Code decides both: no model is asked, so none can block a pretend
 * trade or start one.
 *
 * It cannot place a real order. The order goes through the same risk engine as every other pretend trade,
 * which refuses any live mode, and then to a simulator that works out a price and writes to the practice
 * tables. There is no broker to call.
 *
 * The browser sends back only the order's id, name and number of shares, all three signed at the first tap.
 * The order itself is built again here for the second, so nothing else from the browser reaches it.
 */
import { getDashboardData } from '@/lib/data';
import { tradingCurrency } from '@/lib/fx';
import { markPrice } from '@/lib/mark-price';
import { lastFinishedSession, priceDayOf } from '@/lib/price-as-of';
import { isKnown } from '@/lib/score-words';
import { signClaim, verifyClaim, type IntentClaim } from './intent-signing';
import { buildPaperOrderIntent } from './order-intent-builder';
import { checkPracticeBuy, executeBotRun, readRoom, simulatePaperFill, snapshotOf, type BotRun } from './paper-fills';
import type { PaperIdea } from './paper-idea';
import type { OrderIntent, PreTradeCheck } from './types';

/** A check is good for this long. After it the price may have moved, so the order is checked again. */
export const CHECK_GOOD_FOR_MS = 15 * 60 * 1000;

export interface PaperTryOrder {
  id: string;
  symbol: string;
  quantity: number;
  /** The price, the total and the fee, in the share's own currency. */
  price: number;
  total: number;
  fee: number;
  currency: 'USD' | 'AUD';
}

export type PaperTryCheck =
  | { ok: true; order: PaperTryOrder; warnings: PreTradeCheck[]; token: string }
  | { ok: false; reason: string; blocking?: PreTradeCheck[] };

export type PaperTryFill =
  | { ok: true; order: PaperTryOrder }
  | { ok: false; reason: string; checkAgain?: true; saved?: BotRun['saved']; blocking?: PreTradeCheck[] };

const claimOf = (order: { id: string; symbol: string; quantity: number }, caller: string): IntentClaim => ({
  id: order.id, symbol: order.symbol, side: 'buy', quantity: order.quantity, owner: caller, stage: 'checked', tour: false,
});

/** "26 Oct" for a plain YYYY-MM-DD day. */
const dayAndMonth = (day: string) => new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));

/**
 * Build the order from Lyra's own scan, or say why there is not one. `orderedAt` is the first tap, which the
 * order's id is made from. `now` is this tap: the price must be from
 * the exchange's current session or its last finished one, so a weekend or a holiday never refuses a good close.
 */
async function buildOrder(symbol: string, quantity: number, orderedAt: Date, now: Date): Promise<{ intent: OrderIntent; price: number; currency: 'USD' | 'AUD' } | string> {
  const name = symbol.trim().toUpperCase();
  const data = await getDashboardData();
  const signal = data.signals.find((row) => row.symbol === name);
  if (!signal) return `Lyra has no scan for ${name} yet, so there is no price to use.`;
  if (!isKnown(signal.score)) return `${name} has no score yet, so there is nothing to check it on.`;
  const price = markPrice(signal);
  if (!price) return `Lyra has no price for ${name} right now.`;
  const currency = tradingCurrency(name);
  if (!currency) return `${name} trades in a currency Lyra can't name yet, so it can't go in the practice account.`;
  const priceDay = priceDayOf(signal);
  if (!priceDay) return "Lyra can't tell which day its price for this is from, so it can't be tried yet.";
  if (priceDay < lastFinishedSession(name, now)) return `The latest price Lyra has for this is from ${dayAndMonth(priceDay)}, so it can't be tried yet.`;
  const intent = buildPaperOrderIntent({ userId: 'local', symbol: name, side: 'buy', quantity, referencePrice: price, signalSnapshot: { ...snapshotOf(signal), priceDay }, evidenceRefs: [], now: orderedAt });
  return { intent, price, currency };
}

/** The first tap: the order and the checks it passed, with a token that allows this order and no other. */
export async function checkPaperTry(input: { symbol: string; quantity: number; caller: string; now?: Date }): Promise<PaperTryCheck> {
  const now = input.now ?? new Date();
  const built = await buildOrder(input.symbol, input.quantity, now, now);
  if (typeof built === 'string') return { ok: false, reason: built };
  const { intent, currency } = built;
  const room = await readRoom(intent.symbol);
  if (typeof room === 'string') return { ok: false, reason: room };
  const fill = simulatePaperFill(intent, built.price, room.accountCurrency);
  const report = checkPracticeBuy(intent, fill, room);
  if (!report.passed) return { ok: false, reason: 'This order did not pass the checks.', blocking: report.blocking };
  const order: PaperTryOrder = { id: intent.id, symbol: intent.symbol, quantity: intent.quantity, price: fill.fillPrice, total: fill.notional, fee: fill.simulatedFee, currency };
  return { ok: true, order, warnings: report.warnings, token: signClaim(claimOf(order, input.caller)) };
}

/** The second tap: the same order, checked again and filled on paper, with the idea kept beside it. */
export async function fillPaperTry(input: { id: string; symbol: string; quantity: number; token: unknown; caller: string; idea: PaperIdea; now?: Date }): Promise<PaperTryFill> {
  const checkedAt = Number(/_(\d{13})$/.exec(input.id)?.[1]);
  if (!verifyClaim(claimOf(input, input.caller), input.token) || !Number.isFinite(checkedAt)) {
    return { ok: false, reason: 'This order was not checked, so nothing was bought.', checkAgain: true };
  }
  const now = input.now ?? new Date();
  if (now.getTime() - checkedAt > CHECK_GOOD_FOR_MS) {
    return { ok: false, reason: 'Nothing was bought because the price may have moved since you checked.', checkAgain: true };
  }
  const built = await buildOrder(input.symbol, input.quantity, new Date(checkedAt), now);
  if (typeof built === 'string') return { ok: false, reason: built };
  const { stopPrice, targetPrice } = input.idea;
  if (stopPrice !== undefined && stopPrice >= built.price) return { ok: false, reason: 'Your stop needs to be below the price.' };
  if (targetPrice !== undefined && targetPrice <= built.price) return { ok: false, reason: 'Your target needs to be above the price.' };

  // No owner is passed for alerts: the reader is looking at the answer, and nothing is sent anywhere.
  const run = await executeBotRun({ ...built.intent, reasonCode: 'paper_try', status: 'approved' }, null, input.idea);
  if (run.status === 'blocked_by_risk') return { ok: false, reason: 'This order did not pass the checks.', blocking: run.report?.blocking };
  if (run.status !== 'paper_executed' || !run.fill) return { ok: false, reason: run.error ?? 'Nothing was bought.', ...(run.saved ? { saved: run.saved } : {}) };
  const { fill } = run;
  return { ok: true, order: { id: built.intent.id, symbol: fill.symbol, quantity: fill.quantity, price: fill.fillPrice, total: fill.notional, fee: fill.simulatedFee, currency: built.currency } };
}
