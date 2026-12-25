/**
 * The sales a broker's file lists, as the `sold_lots` table keeps them (migration 128): one row for each piece of a
 * purchase a sale used. Pure. Three steps: write the rows, tell which of them are already kept, and read them back as
 * the return counts them (`true-return.ts`).
 */
import { holdingSplit, knownSplits, type SplitActions } from '@/lib/holding-splits';
import type { LocalHolding } from '@/lib/local-portfolio';
import type { LocalTradeLog } from '@/lib/local-trades';
import { repeatedSales, type ListedSale, type Repeat } from '@/lib/true-return/one-sale-once';
import { alike, saleFingerprints } from '@/lib/true-return/sale-fingerprint';
import { oldestSaleFirst, saleDay, soldShares, soldTax, type SoldLeftOutReason, type SoldShares } from '@/lib/true-return/sold-shares';

/** One sale in a file, and the purchases it used, oldest first. */
export interface FileSale {
  symbol: string;
  currency: string;
  /** YYYY-MM-DD. */
  soldOn: string;
  /** As counted on that day. */
  shares: number;
  /** For one share, before the fee. */
  price: number;
  fee: number;
  /** "broker:number", from a file that numbers its trades, by a broker Lyra knows. */
  tradeNumber: string | null;
  /** `cost` is what was paid for these shares, with their part of the purchase fee. */
  pieces: { shares: number; boughtOn: string | null; cost: number }[];
}

/**
 * One row of `sold_lots`. A sale the files show no purchase for is one row with neither `boughtOn` nor `cost`: it
 * says what was sold and what it came to, and no gain or tax figure counts it (`soldFromLots` names it as left out).
 */
export interface SoldLot {
  symbol: string;
  currency: string;
  quantity: number;
  boughtOn: string | null;
  cost: number | null;
  soldOn: string;
  proceeds: number;
  tradeNumber: string | null;
  fingerprint: string;
  piece: number;
}
export type StoredLot = SoldLot & { id: string };

export const MAX_SOLD_LOTS = 2000;
const TINY = 1e-6;
const round = (value: number) => Math.round(value * 1e6) / 1e6;

/**
 * The rows for every sale of the files read together. `noPurchase` is the sales of the shares the files sell more of
 * than they show bought (`salesWithNoPurchase`): one row each, whole, with no purchase.
 */
export function soldLots(sales: FileSale[], noPurchase: FileSale[] = []): SoldLot[] {
  const fingerprints = saleFingerprints([...sales, ...noPurchase]);
  const matched = sales.flatMap(({ symbol, currency, soldOn, shares, price, fee, tradeNumber, pieces }, i) =>
    pieces.map((part, nth) => ({
      symbol,
      currency,
      quantity: round(part.shares),
      boughtOn: part.boughtOn,
      cost: round(part.cost),
      soldOn,
      proceeds: round(part.shares * price - fee * (part.shares / shares)),
      tradeNumber,
      fingerprint: fingerprints[i],
      piece: nth + 1,
    })));
  const unmatched = noPurchase.map(({ symbol, currency, soldOn, shares, price, fee, tradeNumber }, i) => ({
    symbol,
    currency,
    quantity: round(shares),
    boughtOn: null,
    cost: null,
    soldOn,
    proceeds: round(shares * price - fee),
    tradeNumber,
    fingerprint: fingerprints[sales.length + i],
    piece: 1,
  }));
  return [...matched, ...unmatched];
}

const isDay = (value: unknown) => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && new Date(`${value}T00:00:00Z`).toJSON()?.slice(0, 10) === value;
const isFigure = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isWord = (value: unknown, most: number) => typeof value === 'string' && value.length > 0 && value.length <= most;

/**
 * Whether this can be kept from an import: every check of the table's own, and either a cost, which a matched sale
 * has, or no purchase at all, as one whole row. A cost with no day is a purchase whose day the file did not give.
 */
export function isSoldLot(lot: Partial<SoldLot> | null | undefined): lot is SoldLot {
  const noPurchase = lot?.boughtOn === null && lot.cost === null && lot.piece === 1;
  return !!lot && typeof lot.symbol === 'string' && /^[A-Z0-9.-]{1,12}$/.test(lot.symbol) && typeof lot.currency === 'string' && /^[A-Z]{3}$/.test(lot.currency)
    && isFigure(lot.quantity) && lot.quantity > 0 && isDay(lot.soldOn) && isFigure(lot.proceeds)
    && (noPurchase || ((lot.boughtOn === null || (isDay(lot.boughtOn) && lot.boughtOn! <= lot.soldOn!)) && isFigure(lot.cost) && lot.cost > 0))
    && (lot.tradeNumber === null || isWord(lot.tradeNumber, 120)) && isWord(lot.fingerprint, 200) && Number.isInteger(lot.piece) && lot.piece! > 0;
}

const costed = (lot: SoldLot) => lot.boughtOn !== null && lot.cost !== null;

/** The rows of each sale together. A broker's number says which sale it is; the fingerprint does where there is none. */
export function bySale<T extends SoldLot>(lots: T[]): T[][] {
  const sales = new Map<string, T[]>();
  for (const lot of lots) {
    const sale = lot.tradeNumber === null ? `f ${lot.fingerprint}` : `n ${lot.tradeNumber}`;
    sales.set(sale, [...(sales.get(sale) ?? []), lot]);
  }
  return [...sales.values()];
}

/**
 * Whether a file knows more about these sales than the rows kept: it costs more of the shares, or it finds earlier
 * purchases for them, as sales come off the oldest first and only a longer history has older ones.
 */
function saysMore(sent: SoldLot[], kept: SoldLot[]): boolean {
  const shares = (lots: SoldLot[]) => lots.filter(costed).reduce((sum, { quantity }) => sum + quantity, 0);
  const age = (lots: SoldLot[]) => lots.filter(costed).reduce((sum, { quantity, boughtOn }) => sum + quantity * (Date.parse(boughtOn!) / 86_400_000), 0) / shares(lots);
  const more = shares(sent) - shares(kept);
  // A file that writes fewer places counts a sale a little differently, and knows no more for it.
  return Math.abs(more) > shares(kept) / 100 + TINY ? more > 0 : shares(sent) > 0 && age(kept) - age(sent) > TINY;
}

/** The same purchases, give or take a file's rounding. */
const samePurchases = (sent: SoldLot[], kept: SoldLot[]) =>
  sent.length === kept.length && sent.every((lot, i) => {
    const other = kept[i];
    if (lot.boughtOn !== other.boughtOn || Math.abs(lot.quantity - other.quantity) > 0.006) return false;
    if (lot.cost === null || other.cost === null) return lot.cost === other.cost;
    const each = other.cost / other.quantity;
    return Math.abs(lot.cost / lot.quantity - each) <= each / 200;
  });

/** Whether new sales use a day's purchases of which the kept rows count more than the file does for the same sales. */
function usesTheSame(added: SoldLot[], sent: SoldLot[], kept: SoldLot[]): boolean {
  const on = (lots: SoldLot[], day: string | null) => lots.filter(({ boughtOn }) => boughtOn === day).reduce((sum, { quantity }) => sum + quantity, 0);
  return added.filter(costed).some(({ boughtOn }) => on(kept, boughtOn) - on(sent, boughtOn) > on(sent, boughtOn) / 100 + TINY);
}

/**
 * Whether the file's rows take the place of the kept ones, for every sale of one share at once. Which purchase a sale
 * used depends on the sales before it, so correcting some and not others would count one purchase twice. A shorter
 * history takes nothing over, unless its new sales would use purchases the kept rows already count.
 */
function takesOver(sales: SoldLot[][], matches: Map<SoldLot[], StoredLot[]>, keptSales: number): boolean {
  const known = sales.filter((sale) => matches.has(sale));
  const sent = known.flat();
  const kept = known.flatMap((sale) => matches.get(sale)!);
  if (saysMore(sent, kept)) return true;
  const added = sales.filter((sale) => !matches.has(sale)).flat();
  if (known.every((sale) => samePurchases(sale, matches.get(sale)!))) return false;
  if (saysMore(kept, sent)) return usesTheSame(added, sent, kept);
  return added.length > 0 || known.length === keptSales;
}

export interface SalesPlan {
  insert: SoldLot[];
  /** Ids of the rows a fuller file replaces. They are marked undone, never deleted. */
  undo: string[];
  /** Sales, not rows. */
  added: number;
  already: number;
  /** The names sent that have a sale kept with no purchase once the plan is carried out. Left out when there is none. */
  noPurchase?: string[];
}

/** What to save so that each sale counts once. `kept` is every row of these names that has not been undone. */
export function planSales(sent: SoldLot[], kept: StoredLot[]): SalesPlan {
  const incoming = bySale(sent);
  const stored = bySale(kept);
  const waiting = new Set(stored);
  const matches = new Map<SoldLot[], StoredLot[]>();
  /** The sale without which of the equal ones on that day it is, which depends on the files it was read with. */
  const facts = ([{ fingerprint }]: SoldLot[]) => fingerprint.slice(0, fingerprint.lastIndexOf('|'));
  const pair = (numbered: boolean, same: (sale: SoldLot, stored: SoldLot, factsAgree: boolean, close: boolean) => boolean) => {
    for (const sale of incoming) {
      if (matches.has(sale) || (sale[0].tradeNumber !== null) !== numbered) continue;
      const found = [...waiting].find((stored) => same(sale[0], stored[0], facts(sale) === facts(stored), alike(sale[0].fingerprint, stored[0].fingerprint)));
      if (!found) continue;
      waiting.delete(found);
      matches.set(sale, found);
    }
  };
  // Two numbers are two sales, however alike. The surest matches are taken first, so none is used up by a looser one.
  pair(true, (sale, stored) => sale.tradeNumber === stored.tradeNumber);
  pair(false, (sale, stored) => stored.tradeNumber === null && sale.fingerprint === stored.fingerprint);
  pair(true, (_sale, stored, factsAgree) => stored.tradeNumber === null && factsAgree);
  pair(false, (_sale, _stored, factsAgree) => factsAgree);
  // Last, a file that rounds its figures: the sale it rounds is never saved beside itself.
  pair(true, (_sale, stored, _factsAgree, close) => stored.tradeNumber === null && close);
  pair(false, (_sale, _stored, _factsAgree, close) => close);

  const plan: SalesPlan = { insert: [], undo: [], added: 0, already: 0 };
  const bare = (lot: SoldLot) => lot.boughtOn === null && lot.cost === null;
  const shares = new Map<string, SoldLot[][]>();
  for (const sale of incoming) shares.set(sale[0].symbol, [...(shares.get(sale[0].symbol) ?? []), sale]);
  for (const [symbol, sales] of shares) {
    const replace = takesOver(sales, matches, stored.filter(([lot]) => lot.symbol === symbol).length);
    for (const sale of sales) {
      const match = matches.get(sale);
      if (match) plan.already += 1;
      else plan.added += 1;
      // A sale with no purchase knows no more than any row kept for it, a row with a cost and no day included.
      if (match && (!replace || samePurchases(sale, match) || sale.every(bare))) continue;
      plan.insert.push(...sale.map((lot) => ({ ...lot, tradeNumber: lot.tradeNumber ?? match?.[0].tradeNumber ?? null })));
      plan.undo.push(...(match ?? []).map(({ id }) => id));
    }
  }
  const gone = new Set(plan.undo);
  const names = new Set(sent.map(({ symbol }) => symbol));
  const noPurchase = [...new Set([...kept.filter(({ id }) => !gone.has(id)), ...plan.insert].filter((lot) => bare(lot) && names.has(lot.symbol)).map(({ symbol }) => symbol))];
  return noPurchase.length ? { ...plan, noPurchase } : plan;
}

/** A kept row as it is read back. `savedAt` is the same for every row saved with one press of Save. */
export type ReadLot = SoldLot & { savedAt?: string };

const listedSales = (lots: ReadLot[]) =>
  bySale(lots).map((pieces) => {
    const [{ fingerprint, tradeNumber, savedAt = 'together' }] = pieces;
    const first = pieces.find(({ piece }) => piece === 1);
    return { pieces, fingerprint, tradeNumber, savedAt, from: first && costed(first) ? `${first.boughtOn} ${(first.cost! / first.quantity).toFixed(2)}` : null };
  });

/**
 * Kept sales as the return counts them, beside the account's own lots, which are saved purchase by purchase and so
 * need nothing in `kept`. `splits` and `today` are as in `soldShares`. The rows are in the shares of the day of the
 * sale, so only a split since then changes the count, unless the broker had already restated the trade.
 * A sale saved twice counts once (`repeatedSales`), which needs `savedAt`: rows without it are taken as saved together.
 */
export function soldFromLots(lots: ReadLot[], splits: Record<string, SplitActions | null> | null, today: string): SoldShares {
  const out: SoldShares = { parcels: [], leftOut: [], kept: {} };
  const listed = listedSales(lots);
  const repeats = repeatedSales(listed);
  const repeatOf = new Map<ReadLot, Repeat | undefined>(listed.flatMap((sale) => sale.pieces.map((lot) => [lot, repeats.get(sale)] as const)));
  for (const lot of lots) {
    if (repeatOf.get(lot) === 'same') continue;
    const { symbol, currency, quantity: shares, boughtOn, cost, soldOn, proceeds: worth, fingerprint } = lot;
    const identity = { fingerprint, ...(lot.tradeNumber === null ? {} : { tradeNumber: lot.tradeNumber }) };
    const leave = (reason: SoldLeftOutReason) => out.leftOut.push({ symbol, currency, soldOn, shares, worth, reason, ...identity });
    if (repeatOf.get(lot) === 'perhaps') {
      leave('twice');
      continue;
    }
    if (boughtOn === null || cost === null) {
      leave(boughtOn !== null ? 'cost' : cost !== null ? 'date' : 'record');
      continue;
    }
    const known = knownSplits(splits?.[symbol]);
    const split = known && holdingSplit({ purchaseDate: soldOn, averagePrice: worth / shares }, known, today);
    if (!splits) leave('checking');
    else if (!known || split?.state === 'unknown') leave('split');
    else {
      const sharesToday = split?.state === 'before' ? shares * split.factor : shares;
      out.parcels.push({ symbol, currency, shares, sharesToday, boughtOn, cost, soldOn, worth, tax: soldTax(boughtOn, soldOn), ...identity });
    }
  }
  out.parcels.sort(oldestSaleFirst);
  return out;
}

/**
 * Every sale Lyra knows of, each counted once: those saved from broker files, and those in this device's log that no
 * file has. This is what a return or a tax figure reads, never `soldShares` and `soldFromLots` side by side: a sale
 * typed by hand and then imported is in both.
 * The goal card's colour calls this for a signed-in reader (goal-colour-read.ts). Portfolio's one return, held and
 * sold, counts the same sales (read-sold.ts), and SoldSharesView tells the reader so before they remove one. No tax
 * figure calls it yet.
 * Where the rows cannot tell, a real sale may be left out. It is named as `twice` when a file with no trade numbers
 * was imported at noon and again after another sale of the same count or price that day, and when a typed sale is of a
 * day a file has another sale of the share. It is left out with no word when it is typed with the very day, count and
 * price of one in a file, made at a second broker.
 * One case is still open: a purchase can be counted for two different sales when two brokers'
 * files are saved together and then one of them alone. The rows do not say which broker a purchase was made at, so it
 * cannot be told here.
 */
export function everySale(logs: LocalTradeLog[], holdings: LocalHolding[], lots: ReadLot[], splits: Record<string, SplitActions | null> | null, today: string, zone?: string | null): SoldShares {
  const sells = logs.filter(({ status, side }) => status === 'applied' && side === 'sell');
  const fingerprints = saleFingerprints(sells.map((log) => ({ symbol: log.symbol, soldOn: saleDay(log, zone), shares: Math.abs(log.quantity_delta), price: log.fill_price })));
  const typed = sells.map((log, i) => ({ id: log.id, fingerprint: fingerprints[i], tradeNumber: null, savedAt: null, dayNotGiven: !log.traded_on }));
  const repeats = repeatedSales<ListedSale>([...listedSales(lots), ...typed]);
  const fromLog = soldShares(logs, holdings, splits, today, zone, new Map(typed.flatMap((sale) => (repeats.has(sale) ? [[sale.id, repeats.get(sale)!] as const] : []))));
  const fromLots = soldFromLots(lots, splits, today);
  return {
    parcels: [...fromLog.parcels, ...fromLots.parcels].sort(oldestSaleFirst),
    leftOut: [...fromLog.leftOut, ...fromLots.leftOut],
    kept: fromLog.kept,
  };
}
