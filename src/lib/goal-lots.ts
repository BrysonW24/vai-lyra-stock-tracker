/**
 * Which purchase each share came from, for the goal's two sums. Pure.
 *
 * An account keeps a share bought several times as one holding, with one average price and its first purchase day, and a
 * sale recorded in Ask comes off that average. Read as they are, the shares held and the shares sold would all have been
 * bought on the first day: sell four, buy four again, and those four are there twice in between. So the purchases logged
 * since are taken out of them, each with its own day and price.
 */
import type { HeldLot } from '@/lib/goal-backwards';
import { holdingSplit, inNewShares, type SplitActions } from '@/lib/holding-splits';
import type { PortfolioHolding } from '@/types/scanner';

/** A purchase logged since a day. */
export interface LoggedBuy {
  symbol: string;
  currency: string;
  day: string;
  shares: number;
  price: number;
}

const TINY = 1e-6;
const add = <T>(rows: readonly T[], pick: (row: T) => number) => rows.reduce((sum, row) => sum + pick(row), 0);
/** Still held counts as ending after every sale. */
const endOf = (lot: HeldLot) => lot.soldOn ?? '9999-12-31';

/** The purchases that can be told apart in the holdings: of a share held in one row at most, with no split since. */
export const tellableBuys = (buys: readonly LoggedBuy[], holdings: readonly PortfolioHolding[]): LoggedBuy[] =>
  buys.filter(({ symbol }) => {
    const held = holdings.filter((holding) => holding.symbol === symbol && holding.quantity > 0);
    return held.length < 2 && !held.some((holding) => holding.splitNote);
  });

/**
 * The purchases in today's shares, as the shares held and sold are counted: one logged before a split has its old count
 * and its old price. `splits` has the split record of a share that has split, and only of those. Where one purchase cannot
 * be read across a split, none of that share's are told apart.
 */
export function buysInTodaysShares(buys: readonly LoggedBuy[], splits: Readonly<Record<string, SplitActions>>, today: string): LoggedBuy[] {
  const unclear = new Set<string>();
  const counted = buys.map((buy) => {
    const record = splits[buy.symbol];
    const split = record ? holdingSplit({ purchaseDate: buy.day, averagePrice: buy.price }, record, today) : null;
    if (split?.state === 'unknown') unclear.add(buy.symbol);
    const { quantity, averagePrice } = inNewShares(buy.shares, buy.price, split);
    return { ...buy, shares: quantity, price: averagePrice };
  });
  return counted.filter(({ symbol }) => !unclear.has(symbol));
}

/**
 * One holding, what is left of it and what was sold from it, with its later purchases taken out. Which sale a purchase is
 * set beside changes no total, as long as it was bought by the day of that sale. As they came when the purchases do not fit.
 */
function takeOut<T extends HeldLot>(lots: T[], buys: LoggedBuy[], since: string): T[] {
  if (buys.length === 0) return lots;
  const base = add(lots, (lot) => lot.quantity) - add(buys, (buy) => buy.shares);
  if (base < -TINY) return lots;
  // Bought since that day too: its first purchase cost what the later ones did not.
  const firstSince = lots[0]!.boughtOn! > since;
  const first = (add(lots, (lot) => lot.quantity * lot.boughtPrice) - add(buys, (buy) => buy.shares * buy.price)) / base;
  if (firstSince && !(base > TINY && first > 0)) return lots;
  // The latest purchases go beside what was kept longest, so they fit if they can fit at all.
  const waiting = [...buys].sort((a, b) => b.day.localeCompare(a.day)).map((buy) => ({ ...buy }));
  const out: T[] = [];
  for (const lot of [...lots].sort((a, b) => endOf(b).localeCompare(endOf(a)))) {
    let open = lot.quantity;
    while (open > TINY && waiting.length > 0) {
      const buy = waiting[0]!;
      if (buy.day > endOf(lot)) return lots;
      const shares = Math.min(open, buy.shares);
      out.push({ ...lot, quantity: shares, boughtPrice: buy.price, boughtOn: buy.day });
      open -= shares;
      buy.shares -= shares;
      if (buy.shares <= TINY) waiting.shift();
    }
    if (open > TINY) out.push({ ...lot, quantity: open, ...(firstSince ? { boughtPrice: first } : {}) });
  }
  return out;
}

/** The lots with the purchases logged since a day taken out. A sale from a broker's file has its own purchases already, and is left as it is. */
export function datedByPurchase<T extends HeldLot>(lots: readonly T[], buys: readonly LoggedBuy[], since: string): T[] {
  const mixed = (lot: T) => (!lot.soldOn || lot.atAverage === true) && lot.boughtOn !== null;
  const done = new Set<string>();
  return lots.flatMap((lot) => {
    if (!mixed(lot)) return [lot];
    const one = `${lot.symbol} ${lot.currency}`;
    if (done.has(one)) return [];
    done.add(one);
    const own = lots.filter((other) => mixed(other) && `${other.symbol} ${other.currency}` === one);
    const logged = buys.filter((buy) => `${buy.symbol} ${buy.currency}` === one && buy.shares > 0 && buy.price > 0);
    // Sold out and bought again later is a holding of its own, with a first day of its own.
    const starts = [...new Set(own.map((other) => other.boughtOn!))].sort();
    return starts.flatMap((start, at) => {
      const from = start > since ? start : since;
      const until = starts[at + 1];
      return takeOut(own.filter((other) => other.boughtOn === start), logged.filter(({ day }) => day > from && (!until || day < until)), since);
    });
  });
}
