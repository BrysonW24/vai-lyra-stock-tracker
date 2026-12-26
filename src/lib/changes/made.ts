/**
 * "Changes Lyra made": everything Lyra changed for a reader because they confirmed it on an Ask card,
 * newest first. The same rules serve an account (rows from the database) and Solo (rows from this
 * browser), so the two lists can never tell a change differently.
 *
 * Only confirmed Ask changes count. A name added by hand on the watchlist page, or a trade logged with
 * the form, is not listed. An undone change stays in the list, marked Undone. A change that can no
 * longer be undone stays too, with one line saying why.
 */

import { formatNumber, formatSharePrice, formatShares } from '@/lib/format';
import { tradeCurrency } from '@/lib/symbols';

export type ChangeKind = 'add_watchlist' | 'add_portfolio' | 'log_trade';
export type ChangeState = 'done' | 'undone' | 'gone';

export interface MadeChange {
  /** The change's own id: a confirmed_changes row, or the trade log row for a trade. */
  id: string;
  kind: ChangeKind;
  symbol: string;
  /** When the reader confirmed it (ISO). */
  at: string;
  /** Shares and price the reader typed (a portfolio add or a trade). */
  shares: number | null;
  price: number | null;
  /** A logged trade that was a sale. Absent for a buy and for an add. */
  sold?: boolean;
  currency: string | null;
  state: ChangeState;
  /** Why Undo is not offered, for a change that can no longer be undone. */
  why: string | null;
  /** What Undo acts on: the watchlist or portfolio row the add made, or the trade log row. */
  target: string | null;
  /** The company and its group ("Adobe · Software"), where known. */
  company?: string | null;
}

/** An add as stored: confirmed_changes on an account, the browser's list on Solo. */
export interface AddRecord {
  id: string;
  kind: 'add_watchlist' | 'add_portfolio';
  symbol: string;
  quantity: number | null;
  price: number | null;
  /** The row the add made (account) or the symbol (Solo, where rows are keyed by symbol). */
  target: string;
  at: string;
  undoneAt: string | null;
}

/** A trade log row, account or device. Only those with source 'chat' were confirmed in Ask. */
export interface TradeRecord {
  id: string;
  symbol: string;
  quantity_delta: number;
  fill_price: number;
  currency?: string | null;
  status: 'applied' | 'undone' | string;
  source: string | null;
  created_at: string;
}

/** What the add's row looks like now. Absent from the map = the row is gone. */
export interface TargetNow {
  active: boolean;
  /** When the name went on the watchlist (a re-add resets it). */
  addedAt?: string | null;
  quantity?: number | null;
  price?: number | null;
}

/** A later add of the same name within this long is the same add (the card's write and its record). */
const SAME_ADD_MS = 60_000;

const sameFigure = (a: number | null | undefined, b: number | null | undefined) =>
  a == null || b == null ? a == b : Math.abs(Number(a) - Number(b)) < 1e-9;

export function buildChanges({ adds, trades, targets }: {
  adds: readonly AddRecord[];
  trades: readonly TradeRecord[];
  /** Keyed by AddRecord.target. */
  targets: ReadonlyMap<string, TargetNow>;
}): MadeChange[] {
  const newestFirst = [...adds].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const newestOpen = new Map<string, string>();
  for (const add of newestFirst) {
    const key = `${add.kind}:${add.target}`;
    if (!add.undoneAt && !newestOpen.has(key)) newestOpen.set(key, add.id);
  }

  const fromAdds = newestFirst.map((add): MadeChange => {
    const base = {
      id: add.id, kind: add.kind, symbol: add.symbol, at: add.at,
      shares: add.quantity, price: add.price, currency: null, target: add.target,
    };
    if (add.undoneAt) return { ...base, state: 'undone', why: null };
    const watch = add.kind === 'add_watchlist';
    const gone = (why: string): MadeChange => ({ ...base, state: 'gone', why });
    if (newestOpen.get(`${add.kind}:${add.target}`) !== add.id) {
      return gone(`You added ${add.symbol} again since, so only the newer change can be undone.`);
    }
    const now = targets.get(add.target);
    if (!now || !now.active) {
      return gone(watch ? `${add.symbol} is no longer on your watchlist.` : `${add.symbol} is no longer in your portfolio.`);
    }
    if (watch && now.addedAt && Date.parse(now.addedAt) - Date.parse(add.at) > SAME_ADD_MS) {
      return gone(`You added ${add.symbol} again since, so this change can't be undone.`);
    }
    if (!watch && (!sameFigure(now.quantity, add.quantity) || !sameFigure(now.price, add.price))) {
      return gone("You've changed this holding since, so Lyra won't undo it.");
    }
    return { ...base, state: 'done', why: null };
  });

  const fromTrades = trades
    .filter((trade) => trade.source === 'chat')
    .map((trade): MadeChange => ({
      id: trade.id,
      kind: 'log_trade',
      symbol: trade.symbol,
      at: trade.created_at,
      shares: Math.abs(Number(trade.quantity_delta)),
      ...(Number(trade.quantity_delta) < 0 ? { sold: true } : {}),
      price: Number(trade.fill_price),
      currency: trade.currency ?? null,
      state: trade.status === 'undone' ? 'undone' : 'done',
      why: null,
      target: trade.id,
    }));

  return [...fromAdds, ...fromTrades].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, MADE_CHANGES_LIMIT);
}

export const MADE_CHANGES_LIMIT = 100;

/** A price in its own currency, or a plain number that says it is not known, as the trade log writes it. */
function money(change: MadeChange, price: number): string {
  const currency = tradeCurrency(change.symbol, change.currency);
  return currency === 'unknown' ? `${formatNumber(price, 2)} (currency unknown)` : formatSharePrice(price, currency);
}
const shareCount = (shares: number) => formatShares(shares);

/** The row's first line: what changed. */
export function changeTitle(change: MadeChange): string {
  if (change.kind === 'add_watchlist') return `Added ${change.symbol} to your watchlist`;
  if (change.kind === 'add_portfolio') return `Added ${change.symbol} to your portfolio`;
  return change.shares != null && change.price != null
    ? `Logged: ${change.sold ? 'sold' : 'bought'} ${shareCount(change.shares)} ${change.symbol} at ${money(change, change.price)}`
    : `Logged: ${change.sold ? 'sold' : 'bought'} ${change.symbol}`;
}

/** The figures the reader typed, for a portfolio add ("10 at $400.00"). */
export function changeFigures(change: MadeChange): string | null {
  if (change.kind !== 'add_portfolio' || change.shares == null) return null;
  return change.price != null ? `${shareCount(change.shares)} at ${money(change, change.price)}` : `${shareCount(change.shares)} shares`;
}

/**
 * What Undo puts back for an add, said in the sheet before the reader agrees, one sentence a part so
 * each sits on its own line. A trade has none here: the sheet uses the trade log's own words, which
 * know when a holding changed since.
 */
export function undoParts(change: MadeChange): string[] | null {
  if (change.kind === 'add_watchlist') return [`${change.symbol} comes off your watchlist.`, 'Its price level and note go with it.'];
  if (change.kind === 'add_portfolio') {
    const figures = changeFigures(change);
    return [figures ? `${change.symbol} comes off your portfolio: ${figures}.` : `${change.symbol} comes off your portfolio.`];
  }
  return null;
}

/** Said once the undo went through. */
export function undoneLine(change: MadeChange): string {
  if (change.kind === 'add_watchlist') return `${change.symbol} is off your watchlist.`;
  if (change.kind === 'add_portfolio') return `${change.symbol} is off your portfolio.`;
  return `The ${change.symbol} trade is reversed.`;
}
