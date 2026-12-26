/**
 * When a practice account is below nought, what stops then, and what starting again does. All pretend money. Drawn in
 * practice-account-orders-v3-b.html, S6 to S9 and S11.
 *
 * Only one thing takes practice cash below nought: a pretend short whose price jumped past the point where it closes
 * itself (ruled 26 Dec 2026). A buy is refused when there is not enough cash, and a stop only sells a share held.
 * Pure: no network and nothing saved.
 */
import { commissionFor, PAPER_SLIPPAGE_RATE } from '@/lib/edge/costs';
import { currencyCostOn } from './paper-money';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A short that has just closed. Every amount is in the account's currency, and the short's two at one exchange rate. */
export interface ShortClosed {
  /** Practice cash that was free just before, without this short's or any other's set-aside money. */
  free: number;
  /** Cash held for waiting buy orders. */
  waiting: number;
  /** What was set aside for this short when it opened. */
  setAside: number;
  /** What it lost, with both fees. Under zero when it gained. */
  lost: number;
  /** Whether an earlier short had already taken this account below nought (`standingOf`). */
  alreadyBelow: boolean;
}

export interface AfterShort {
  /**
   * What is free now. Under zero only when the account is below nought. Kept to tell that, and not to show as the
   * practice cash: the account's own figure moves with the exchange rate, and this one leaves that move out.
   */
  cash: number;
  /** How much of the loss was more than the money set aside. */
  pastSetAside: number;
  cancelsWaiting: boolean;
  below: boolean;
}

/**
 * Where a short's loss comes from: the money set aside, then free cash, then the cash held for waiting buys, which are
 * all cancelled. Only what is left after those is below nought.
 */
export function afterShort({ free, waiting, setAside, lost, alreadyBelow }: ShortClosed): AfterShort {
  // A holding's cost counted at today's exchange rate can put free cash a little under zero. That is no loss of theirs.
  // Once an earlier short has taken the account below nought it is a real one, and stays counted.
  const had = alreadyBelow ? free : Math.max(0, free);
  const before = round2(had + setAside - lost);
  const cancelsWaiting = before < 0 && waiting > 0;
  const cash = cancelsWaiting ? round2(before + waiting) : before;
  return { cash, pastSetAside: round2(Math.max(0, lost - setAside)), cancelsWaiting, below: cash < 0 };
}

/** A closed short, with the practice cash `afterShort` left. Null when that could not be read. */
export interface ShortOnRecord {
  symbol: string;
  closedAt: string;
  cashAfter: number | null;
}

export type Standing =
  | { state: 'open' }
  /** The first short that took the account below nought, and how far. */
  | { state: 'below'; by: { symbol: string; closedAt: string; cash: number } }
  | { state: 'unread' };

/**
 * Whether new practice trades have stopped. It goes by the moment a short closed and not by the cash there is now, so
 * selling a share afterwards does not lift it, and a move in an exchange rate cannot cause it. Give it the current
 * account's shorts only: one from an account that has ended would stop the new one.
 */
export function standingOf(shorts: readonly ShortOnRecord[]): Standing {
  const below = shorts
    .filter((short): short is ShortOnRecord & { cashAfter: number } => short.cashAfter !== null && short.cashAfter < 0)
    .sort((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt))[0];
  if (below) return { state: 'below', by: { symbol: below.symbol, closedAt: below.closedAt, cash: below.cashAfter } };
  return shorts.some((short) => short.cashAfter === null) ? { state: 'unread' } : { state: 'open' };
}

/** `order` is any new waiting order. `sell` and `buy_back` are the ways out, which always stay open. */
export type PracticeAction = 'buy' | 'order' | 'short' | 'sell' | 'buy_back';
export type TradeStopped = 'below_nought' | 'standing_unread';

/** Why the server refuses this, or null when it may go ahead. An account that could not be read takes no new trade. */
export function stoppedFor(action: PracticeAction, standing: Standing): TradeStopped | null {
  if (action === 'sell' || action === 'buy_back' || standing.state === 'open') return null;
  return standing.state === 'below' ? 'below_nought' : 'standing_unread';
}

interface Open {
  symbol: string;
  /** In today's shares. */
  shares: number;
  /** The last close, in the share's own currency. Null when it, or the share's splits, could not be read. */
  price: number | null;
  /** The account's currency for one unit of the share's own. Null when there is no rate. */
  rate: number | null;
}
export type StillOpen =
  /** `payCurrency` is how many of the shares pay the currency cost. Those bought before practice trades did, do not. */
  | (Open & { kind: 'shares'; payCurrency: number })
  /** `soldFor` is what the sale brought in after its fee, in the share's own currency. `setAside` is in the account's. */
  | (Open & { kind: 'short'; soldFor: number; setAside: number });

export interface StartAgainInput {
  standing: Standing;
  /** Practice cash now, without any short's set-aside money. */
  cash: number;
  open: readonly StillOpen[];
  /** Orders still waiting. */
  waitingOrders: number;
  /** What a new account opens with today, worked out as it is for a first one. */
  startsWith: number;
  accountCurrency: string;
}

export interface Closing {
  symbol: string;
  kind: StillOpen['kind'];
  shares: number;
  /** What it is sold or bought back at: the last close with the usual 0.1% against the person. */
  price: number;
  fee: number;
}

export type StartAgain =
  /** Offered only below nought: at any other time it would let a person wipe a bad run. */
  | { state: 'not_offered' }
  /** Nothing is closed and nothing opens until every one of these can be priced. Empty when it is the account itself. */
  | { state: 'unread'; symbols: string[] }
  | { state: 'ready'; closings: Closing[]; cancels: number; lastFigure: number; startsWith: number };

/** What starting again would do. `lastFigure` is what the old account ends on, once everything in it is closed. */
export function planStartAgain({ standing, cash, open, waitingOrders, startsWith, accountCurrency }: StartAgainInput): StartAgain {
  if (standing.state === 'open') return { state: 'not_offered' };
  if (standing.state === 'unread') return { state: 'unread', symbols: [] };
  const readable = (item: StillOpen) => item.price !== null && item.price > 0 && item.rate !== null && item.rate > 0;
  const unread = open.filter((item) => !readable(item)).map((item) => item.symbol);
  if (unread.length > 0) return { state: 'unread', symbols: [...new Set(unread)].sort() };
  let lastFigure = cash;
  const closings = open.map((item): Closing => {
    const short = item.kind === 'short';
    const price = round2(item.price! * (1 + (short ? PAPER_SLIPPAGE_RATE : -PAPER_SLIPPAGE_RATE)));
    const value = round2(price * item.shares);
    const fee = commissionFor(value);
    if (item.kind === 'short') lastFigure += item.setAside + (item.soldFor - value - fee) * item.rate!;
    else lastFigure += (value - fee - (currencyCostOn(price * item.payCurrency, item.symbol, accountCurrency) ?? 0)) * item.rate!;
    return { symbol: item.symbol, kind: item.kind, shares: item.shares, price, fee };
  });
  return { state: 'ready', closings, cancels: waitingOrders, lastFigure: round2(lastFigure), startsWith };
}
