/**
 * Try an idea with pretend money, in two taps. The first (`offerPaperTry`) works out what each amount buys and
 * checks each order. The second (`fillPaperTry`) fills the one chosen on paper and keeps the idea with it. Code decides both: no model is asked, so none can block a pretend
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
import { amountsIn } from '@/lib/edge/costs';
import { formatSignedPercent } from '@/lib/format';
import { MARKET_DAY_ZONE } from '@/lib/calendar';
import { tradingCurrency } from '@/lib/fx';
import { moveDayWords } from '@/lib/home-words';
import type { DailyPriceSeries } from '@/lib/live-signals';
import { localDayIso } from '@/lib/local-day';
import { markPrice, orderPriceFrom, type OrderPriceFrom } from '@/lib/mark-price';
import { exchangeOf } from '@/lib/market-calendar';
import { priceDayOf, priceSources } from '@/lib/price-as-of';
import { onesToWatch, type WatchReason } from '@/lib/watch-reasons';
import type { SignalRow } from '@/types/scanner';
import { whyNotTry } from './can-try';
import { signClaim, verifyClaim, type IntentClaim } from './intent-signing';
import { buildPaperOrderIntent } from './order-intent-builder';
import { orderSaved } from './paper-account-repo';
import { PAPER_BOT_MAX_SHARES } from './paper-bot-link';
import { checkPracticeBuy, executeBotRun, NO_CURRENCY, readRoom, simulatePaperFill, snapshotOf, type BotRun, type PaperFill } from './paper-fills';
import { indexFor, type PaperIdea } from './paper-idea';
import { costIn, paperRates, shareOfAccount, type PracticeRoom } from './paper-money';
import { readPaperRisk, type PaperRisk } from './paper-risk';
import { RESULT_DAYS, tradingDayAfter, type ResultDays } from './pretend-trades';
import { siteHasAccounts } from './site-accounts';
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

/** One amount and what it buys. Money is in the account's currency unless it says otherwise. */
export interface PaperTrySize {
  /** The pretend money picked. Null when the person gave the number of shares. */
  amount: number | null;
  /** 0 when one share costs more than the amount. */
  shares: number;
  cost: number;
  /** The same cost in the share's own currency. */
  costOwn: number;
  /** The part of `cost` that is for changing money. 0: the share is in the account's currency. Null: Lyra can't tell, so none is counted. */
  currencyCost: number | null;
  cashLeft: number;
  /** How much of the practice account this share would be, in percent, with what is already held. Null: nothing would be bought, or the account's value is not known. */
  accountShare: number | null;
  /** The amount would have bought more, but this is the most shares one pretend trade can hold. */
  mostShares: boolean;
  /** Allows this order and no other. Null: it cannot be bought, and `refused` says why. */
  token: string | null;
  refused?: { headline: string; line: string };
}

export interface PaperTryOffer {
  ok: true;
  id: string;
  symbol: string;
  company: string;
  price: number;
  /** Where the price came from, in the words the rest of the app uses. It is a price of Lyra's own scan, which names no other source, so today this is always "Yahoo Finance". */
  priceFrom: string;
  /** The session that price is from, so the practice ticket can name its day. */
  from?: OrderPriceFrom;
  /** The share's own currency. */
  currency: 'USD' | 'AUD';
  move: { text: string; tone: 'up' | 'down' | 'flat' };
  reasons: WatchReason[];
  risk: PaperRisk;
  /** The practice account's currency, its cash, and the rate used when the share is in another one. */
  account: string;
  cash: number;
  rate: { rate: number; day: string } | null;
  /** What one share costs, with its fee and currency cost. */
  oneCosts: number;
  /** The smallest amount there is. With less practice cash than that, `sizes` is empty. */
  smallest: number;
  sizes: PaperTrySize[];
}

/** No offer, and why. `wait`: trying again now cannot help. `needsCurrency`: the person has to choose their currency first. */
export interface PaperTryNoOffer {
  ok: false;
  reason: string;
  wait?: true;
  needsCurrency?: true;
}

/** When Lyra looks again, and what it sets the trade against. Null where the copy keeps no results. */
export interface PaperTryChecks {
  days: Array<{ days: ResultDays; on: string }>;
  index: 'STW.AX' | 'QQQ' | null;
}

export type PaperTryFill =
  | { ok: true; order: PaperTryOrder; checks: PaperTryChecks | null }
  | { ok: false; reason: string; checkAgain?: true; saved?: BotRun['saved']; blocking?: PreTradeCheck[] };

const claimOf = (order: { id: string; symbol: string; quantity: number }, caller: string): IntentClaim => ({
  id: order.id, symbol: order.symbol, side: 'buy', quantity: order.quantity, owner: caller, stage: 'checked', tour: false,
});

interface BuiltOrder {
  intent: OrderIntent;
  price: number;
  currency: 'USD' | 'AUD';
  signal: SignalRow;
  priceDay: string;
  /** Its finished daily closes, up to a year of them. Null when they could not be read. */
  prices: DailyPriceSeries | null;
}

/** Why there is no order. `wait`: trying again now cannot help, so the sheet does not offer it. */
interface NoOrder {
  reason: string;
  wait?: true;
}

/**
 * The reason tags the sheet shows for a name: worked out here from Lyra's own scan, at both taps, and never taken
 * from the browser. The second tap's are kept with the trade, so Track Record can show what Lyra read when it was bought.
 */
const reasonsShown = (signal: SignalRow): WatchReason[] => onesToWatch([signal], [], false).ones[0]?.reasons ?? [];

/**
 * Build the order from Lyra's own scan, or say why there is not one. `orderedAt` is the first tap, which the
 * order's id is made from. `now` is this tap: the price must be from
 * the exchange's current session or its last finished one, so a weekend or a holiday never refuses a good close.
 */
async function buildOrder(symbol: string, quantity: number, orderedAt: Date, now: Date): Promise<BuiltOrder | NoOrder> {
  const name = symbol.trim().toUpperCase();
  const history: { prices: DailyPriceSeries | null } = { prices: null };
  const data = await getDashboardData({ symbol: name, receive: (series) => { history.prices = series; } });
  if (data.unavailable) return 'Lyra could not read its scan just now, so try again.';
  const signal = data.signals.find((row) => row.symbol === name);
  const why = whyNotTry(signal, name, now);
  // A price missing just now, or a scan that was not read, can be there a moment later. The rest wait for the next scan.
  if (why) return { reason: why.reason, ...(why.kind === 'no_price' || data.unavailable ? {} : { wait: true as const }) };
  const [price, currency, priceDay] = [markPrice(signal), tradingCurrency(name), signal ? priceDayOf(signal) : null];
  if (!signal || !currency || !priceDay) return { reason: `Lyra has no price for ${name} right now.` };
  const intent = buildPaperOrderIntent({ userId: 'local', symbol: name, side: 'buy', quantity, referencePrice: price, signalSnapshot: { ...snapshotOf(signal), priceDay, reasons: reasonsShown(signal) }, evidenceRefs: [], now: orderedAt });
  return { intent, price, currency, signal, priceDay, prices: history.prices };
}

/** The days Lyra looks at a pretend trade again, counted from the day its price is from, as Track Record counts them. */
const checkDays = (symbol: string, priceDay: string): PaperTryChecks['days'] =>
  RESULT_DAYS.flatMap((days) => {
    const on = tradingDayAfter(priceDay, days, exchangeOf(symbol));
    return on ? [{ days, on }] : [];
  });

const round2 = (value: number) => Math.round(value * 100) / 100;

/** What a buy costs with its fee and the cost of changing money, in the share's own currency. */
const ownCost = (fill: PaperFill) => fill.notional + fill.simulatedFee + (fill.currencyCost ?? 0);

/** The most whole shares whose whole cost, fee and currency cost included, stays inside the amount. */
function sharesFor(amount: number, built: BuiltOrder, room: PracticeRoom): number {
  const costs = (shares: number) => costIn(room, simulatePaperFill({ ...built.intent, quantity: shares }, built.price, room.accountCurrency));
  let shares = Math.min(PAPER_BOT_MAX_SHARES, Math.floor(amount / (built.price * room.perUnit)));
  while (shares > 0 && costs(shares) > amount) shares -= 1;
  return shares;
}

function sizeOf(shares: number, amount: number | null, built: BuiltOrder, room: PracticeRoom, caller: string): PaperTrySize {
  const intent: OrderIntent = { ...built.intent, quantity: shares, notionalValue: round2(shares * built.price) };
  const fill = simulatePaperFill(intent, built.price, room.accountCurrency);
  const cost = costIn(room, fill);
  const size = {
    amount, shares, cost: round2(cost), costOwn: round2(ownCost(fill)), cashLeft: round2(Math.max(0, room.cash - cost)),
    currencyCost: fill.currencyCost === null ? null : round2(fill.currencyCost * room.perUnit),
    accountShare: shareOfAccount(room, intent.notionalValue),
    mostShares: amount !== null && shares === PAPER_BOT_MAX_SHARES,
  };
  if (shares === 0) return { ...size, cost: 0, costOwn: 0, currencyCost: 0, cashLeft: round2(room.cash), accountShare: null, token: null };
  const report = checkPracticeBuy(intent, fill, room);
  if (report.passed) return { ...size, token: signClaim(claimOf({ id: intent.id, symbol: intent.symbol, quantity: shares }, caller)) };
  const stopped = report.blocking[0];
  return { ...size, accountShare: null, token: null, refused: { headline: `${stopped?.label ?? 'This order did not pass the checks'}.`, line: stopped?.detail ?? 'Nothing was bought.' } };
}

/**
 * The first tap: everything the sheet shows, in one answer. With no `shares` it is what each amount buys, never
 * more than the practice cash. With `shares`, as from a plan, it is that many and no other.
 */
export async function offerPaperTry(input: { symbol: string; shares?: number; caller: string; now?: Date }): Promise<PaperTryOffer | PaperTryNoOffer> {
  const now = input.now ?? new Date();
  const built = await buildOrder(input.symbol, input.shares ?? 1, now, now);
  if ('reason' in built) return { ok: false, ...built };
  const { intent, signal, price, currency, priceDay } = built;
  const first = checkDays(intent.symbol, priceDay)[0]?.on ?? null;
  const [room, risk] = await Promise.all([
    readRoom(intent.symbol),
    readPaperRisk({ symbol: intent.symbol, today: localDayIso(now, exchangeOf(intent.symbol) === 'ASX' ? MARKET_DAY_ZONE.au : MARKET_DAY_ZONE.us), checkDay: first, prices: built.prices }),
  ]);
  if (typeof room === 'string') return { ok: false, reason: room, ...(room === NO_CURRENCY ? { needsCurrency: true as const } : {}) };
  const used = (await paperRates([intent.symbol], room.currency)).used[0];
  const move = signal.priceChange1d;
  const known = Number.isFinite(move);
  const one = simulatePaperFill({ ...intent, quantity: 1 }, price, room.accountCurrency);
  return {
    ok: true,
    id: intent.id,
    symbol: intent.symbol,
    company: signal.companyName,
    price,
    priceFrom: priceSources([{}]),
    from: orderPriceFrom({ signals: [signal] }, intent.symbol),
    currency,
    move: known ? { text: `${formatSignedPercent(move)} ${moveDayWords([signal], now)}`, tone: move > 0 ? 'up' : move < 0 ? 'down' : 'flat' } : { text: 'Move not read', tone: 'flat' },
    reasons: reasonsShown(signal),
    risk,
    account: room.currency,
    cash: round2(room.cash),
    rate: used ? { rate: used.rate, day: used.session } : null,
    oneCosts: round2(costIn(room, one)),
    smallest: amountsIn(room.currency)[0],
    sizes: input.shares !== undefined
      ? [sizeOf(input.shares, null, built, room, input.caller)]
      : amountsIn(room.currency).filter((amount) => amount <= room.cash).map((amount) => sizeOf(sharesFor(amount, built, room), amount, built, room, input.caller)),
  };
}

/**
 * Whether an order the browser has no answer for was bought. It buys nothing. `notYours`: the order was not checked for
 * this reader, as when someone else has signed in since, so it says nothing about their account.
 */
export async function wasBought(input: { id: string; symbol: string; quantity: number; token: unknown; caller: string }): Promise<{ ok: true; bought: boolean } | { ok: false; reason: string; notYours?: true }> {
  if (!verifyClaim(claimOf(input, input.caller), input.token)) return { ok: false, notYours: true, reason: 'This order was not checked, so nothing was bought.' };
  const saved = await orderSaved(input.id);
  return saved === 'unread' ? { ok: false, reason: 'Lyra could not check your last buy just now.' } : { ok: true, bought: saved };
}

/** The second tap: the same order, checked again and filled on paper, with the idea kept beside it. */
export async function fillPaperTry(input: { id: string; symbol: string; quantity: number; token: unknown; caller: string; idea: PaperIdea; /** The most it may cost with its fee and currency cost, in the share's own currency. */ upTo?: number; now?: Date }): Promise<PaperTryFill> {
  const checkedAt = Number(/_(\d{13})$/.exec(input.id)?.[1]);
  if (!verifyClaim(claimOf(input, input.caller), input.token) || !Number.isFinite(checkedAt)) {
    return { ok: false, reason: 'This order was not checked, so nothing was bought.', checkAgain: true };
  }
  const now = input.now ?? new Date();
  if (now.getTime() - checkedAt > CHECK_GOOD_FOR_MS) {
    return { ok: false, reason: 'Nothing was bought because the price may have moved since you checked.', checkAgain: true };
  }
  const built = await buildOrder(input.symbol, input.quantity, new Date(checkedAt), now);
  if ('reason' in built) return { ok: false, reason: built.reason };
  const { stopPrice, targetPrice } = input.idea;
  if (stopPrice !== undefined && stopPrice >= built.price) return { ok: false, reason: 'Your stop needs to be below the price.' };
  if (targetPrice !== undefined && targetPrice <= built.price) return { ok: false, reason: 'Your target needs to be above the price.' };

  if (input.upTo !== undefined) {
    const room = await readRoom(built.intent.symbol);
    if (typeof room === 'string') return { ok: false, reason: room };
    if (ownCost(simulatePaperFill(built.intent, built.price, room.accountCurrency)) - input.upTo >= 0.005) {
      return { ok: false, reason: 'Nothing was bought because the price has gone up since you checked.', checkAgain: true };
    }
  }

  // No owner is passed for alerts: the reader is looking at the answer, and nothing is sent anywhere.
  const run = await executeBotRun({ ...built.intent, reasonCode: 'paper_try', status: 'approved' }, null, input.idea, built.price);
  if (run.status === 'blocked_by_risk') return { ok: false, reason: 'This order did not pass the checks.', blocking: run.report?.blocking };
  if (run.status !== 'paper_executed' || !run.fill) return { ok: false, reason: run.error ?? 'Nothing was bought.', ...(run.saved ? { saved: run.saved } : {}) };
  const { fill } = run;
  return { ok: true, order: { id: built.intent.id, symbol: fill.symbol, quantity: fill.quantity, price: fill.fillPrice, total: fill.notional, fee: fill.simulatedFee, currency: built.currency }, checks: siteHasAccounts() ? { days: checkDays(fill.symbol, built.priceDay), index: indexFor(fill.symbol) } : null };
}
