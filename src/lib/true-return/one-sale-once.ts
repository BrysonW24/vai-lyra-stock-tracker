/**
 * Which sales are listed twice, so that the return counts each once. Pure, and it changes nothing that is saved.
 *
 * Saving already knows a sale it has kept (`planSales`). It cannot know a sale whose day, count or price was edited in
 * the file since, one order that another file lists in parts, or a sale typed into this device's log. Those are found
 * here, when the sales are read.
 *
 * Two trade numbers are always two sales, and so are two that were saved together. Of two that are the same, the one
 * saved last counts, and a file's before a typed one. Where they only may be the same, the other is given no figure
 * and is named with the reason `twice`: it may be real, and a sale left out by name is better than one counted twice.
 */
import { alike, roundsTo } from '@/lib/true-return/sale-fingerprint';

export interface ListedSale {
  /** From `saleFingerprints`. */
  fingerprint: string;
  tradeNumber: string | null;
  /** The same for all saved with one press of Save. Null for a sale typed into the device's log. */
  savedAt: string | null;
  /** The first purchase it used and what a share of it cost, as words to compare. */
  from?: string | null;
  /** Typed with no day, so its day is the day it was typed: it was sold then or before. */
  dayNotGiven?: boolean;
}

/** `same`: this very sale is listed already. `perhaps`: it may be. */
export type Repeat = 'same' | 'perhaps';

/** A file may give the day the money moved, two trading days after the sale, with a weekend between. */
const DAYS_APART = 4;
/** A whole order's price is its parts' average, and may be typed roughly. */
const PRICE_APART = 0.02;
/** A count and price restated after a share split come to the same money, but for the rounding of the price. */
const WORTH_APART = 0.002;
/** How many ways to add up a day's sales are tried for one order. */
const MOST_TRIES = 5000;

interface Facts {
  /** Days since 1970. */
  day: number;
  count: string;
  price: string;
  shares: number;
  each: number;
}

/** Null when the words are not a fingerprint's: such a sale is compared with nothing. */
function factsOf({ fingerprint }: ListedSale): Facts | null {
  const [day, , , count, price, nth] = fingerprint.split('|');
  const facts = { day: Date.parse(day) / 86_400_000, count, price, shares: Number(count), each: Number(price) };
  return nth && [facts.day, facts.shares, facts.each].every(Number.isFinite) && facts.shares > 0 ? facts : null;
}
const shareOf = ({ fingerprint }: ListedSale) => fingerprint.split('|')[1] ?? '';

/** A sale of one share while it is compared. */
interface Seen<T> {
  sale: T;
  facts: Facts;
  typed: boolean;
  /**
   * The counted sales it stands for, one token each, or a token for each part of one. A sale set aside stands for the
   * one that counts, so what is like either is a repeat, and one record repeats a token once.
   */
  tokens: Set<number>;
}

const figuresAgree = (a: number, b: number, asWritten: string, other: string) => Math.abs(a - b) < 0.006 && roundsTo(asWritten, other);
const twoNumbers = <T extends ListedSale>(a: Seen<T>, b: Seen<T>) => a.sale.tradeNumber !== null && b.sale.tradeNumber !== null;
/** Typed with no day, so made on any day up to the one it was typed. */
const soldBefore = <T extends ListedSale>(older: Seen<T>, newer: Seen<T>) => older.typed && !!older.sale.dayNotGiven && newer.facts.day < older.facts.day;
const daysAgree = <T extends ListedSale>(older: Seen<T>, newer: Seen<T>) => Math.abs(older.facts.day - newer.facts.day) <= DAYS_APART || soldBefore(older, newer);

/** Saving has compared the saved ones already, so two that only look alike were both in one file. */
function isSame<T extends ListedSale>(older: Seen<T>, newer: Seen<T>): boolean {
  if (older.typed) return alike(older.sale.fingerprint, newer.sale.fingerprint);
  return !twoNumbers(older, newer) && older.sale.fingerprint === newer.sale.fingerprint;
}

/**
 * How likely two are one sale: 0 for not, and 3 for the most. Two of the three facts agree, or the money does, and the
 * days are near. A typed sale is allowed more: its price may be rough, a file that has a sale that day should have it
 * too, and one typed with no day was made then or before.
 */
function likeness<T extends ListedSale>(older: Seen<T>, newer: Seen<T>): number {
  if (twoNumbers(older, newer)) return 0;
  const [a, b] = [older.facts, newer.facts];
  const count = figuresAgree(a.shares, b.shares, a.count, b.count);
  const price = figuresAgree(a.each, b.each, a.price, b.price);
  const near = daysAgree(older, newer);
  // The same in all three, and still listed apart: one file had them both.
  if (count && price && a.day === b.day) return 0;
  if (count && price) return near || (!older.typed && !!older.sale.from && older.sale.from === newer.sale.from) ? 3 : 0;
  if (a.day === b.day && (count || price)) return 2;
  if (near && Math.abs(a.shares * a.each - b.shares * b.each) <= a.shares * a.each * WORTH_APART) return 2;
  if (!older.typed) return 0;
  return a.day === b.day || (count && near) || (price && soldBefore(older, newer)) ? 1 : 0;
}

/** The sales of one day that add up to this one order, at about its price. Null when none do. */
function partsOf<T extends ListedSale>(whole: Seen<T>, sales: Seen<T>[]): Seen<T>[] | null {
  const days = new Map<number, Seen<T>[]>();
  for (const sale of sales) if (sale.facts.shares < whole.facts.shares) days.set(sale.facts.day, [...(days.get(sale.facts.day) ?? []), sale]);
  const best = { parts: null as Seen<T>[] | null, apart: PRICE_APART };
  for (const day of days.values()) {
    day.sort((a, b) => b.facts.shares - a.facts.shares);
    const rest = day.map((_, i) => day.slice(i).reduce((sum, { facts }) => sum + facts.shares, 0));
    let tries = 0;
    const add = (from: number, need: number, paid: number, parts: Seen<T>[]) => {
      if (Math.abs(need) < 0.006 && parts.length > 1) {
        // A sale and an edit of it are not two parts.
        const tokens = parts.flatMap((part) => [...part.tokens]);
        if (new Set(tokens).size < tokens.length) return;
        const apart = Math.abs(paid / (whole.facts.shares * whole.facts.each) - 1);
        if (apart <= best.apart) Object.assign(best, { parts, apart });
        return;
      }
      for (let i = from; i < day.length && rest[i] > need - 0.006 && tries < MOST_TRIES; i += 1) {
        const { shares, each } = day[i].facts;
        tries += 1;
        if (shares < need + 0.006) add(i + 1, need - shares, paid + shares * each, [...parts, day[i]]);
      }
    };
    add(0, whole.facts.shares, 0, []);
  }
  return best.parts;
}

interface Compared<T> {
  seen: Seen<T>[];
  /** The record's own sales, each with the tokens it stands for. */
  record: Seen<T>[];
  repeats: Map<T, Repeat>;
  /** The last token given out. */
  last: number;
  /** Shares of the record that nothing seen explains. */
  unlike: number;
}

/** One record against those saved after it. `partsFirst`: orders in parts are looked for before looser pairs. */
function compared<T extends ListedSale>(before: Seen<T>[], own: Seen<T>[], from: number, partsFirst: boolean): Compared<T> {
  const copy = (sales: Seen<T>[]) => sales.map((sale) => ({ ...sale, tokens: new Set(sale.tokens) }));
  const seen = copy(before);
  const record = copy(own);
  const repeats = new Map<T, Repeat>();
  let last = from;
  let left = record;
  // The sales of one record are all different, so each counted sale can be only one of them.
  const taken = new Set<number>();
  const free = () => seen.filter(({ tokens }) => ![...tokens].some((token) => taken.has(token)));
  const mark = (repeat: Repeat, older: Seen<T>, tokens: Set<number>) => {
    repeats.set(older.sale, repeat);
    older.tokens = tokens;
    for (const token of tokens) taken.add(token);
    left = left.filter((sale) => sale !== older);
  };
  for (const sale of record) {
    const same = free().find((other) => isSame(sale, other));
    if (same) mark('same', sale, new Set(same.tokens));
  }

  const inParts = () => {
    for (const whole of left) {
      const parts = partsOf(whole, free().filter((part) => !twoNumbers(whole, part) && daysAgree(whole, part)));
      if (parts) mark('perhaps', whole, new Set(parts.flatMap(({ tokens }) => [...tokens])));
    }
    for (const whole of free()) {
      if ([...whole.tokens].some((token) => taken.has(token))) continue;
      const parts = partsOf(whole, left.filter((part) => !twoNumbers(part, whole) && daysAgree(part, whole)));
      if (!parts) continue;
      const [token] = whole.tokens;
      const splits = whole.tokens.size === 1;
      // One token for each part, in every sale that stands for the whole, so that a third record can repeat each.
      const each = parts.map((_, i) => (i === 0 ? token : (last += 1)));
      if (splits) for (const { tokens } of seen) if (tokens.has(token)) each.forEach((part) => tokens.add(part));
      parts.forEach((part, i) => mark('perhaps', part, splits ? new Set([each[i]]) : new Set(whole.tokens)));
    }
  };

  // Each token's repeat in this record. A pair made early may change partner later, and never loses one, so that as
  // many as can be are paired and the likeliest are paired first.
  const pairs = new Map<number, Seen<T>>();
  const pairUp = (least: number) => {
    for (const older of left) {
      const whole = free().find((other) => other.tokens.size > 1 && likeness(older, other) >= least);
      if (whole) mark('perhaps', older, new Set(whole.tokens));
    }
    const single = seen.filter(({ tokens }) => tokens.size === 1 && (pairs.has([...tokens][0]) || !taken.has([...tokens][0])));
    const place = (older: Seen<T>, tried: Set<number>): boolean => {
      for (const other of single) {
        const [token] = other.tokens;
        if (tried.has(token) || likeness(older, other) < least) continue;
        tried.add(token);
        const holder = pairs.get(token);
        if (holder && !place(holder, tried)) continue;
        pairs.set(token, older);
        mark('perhaps', older, new Set([token]));
        return true;
      }
      return false;
    };
    for (const older of left) place(older, new Set());
  };
  // The surest first, so that a looser match does not use one up.
  pairUp(3);
  if (partsFirst) inParts();
  pairUp(2);
  if (!partsFirst) inParts();
  pairUp(1);
  const unlike = left.reduce((sum, { facts }) => sum + facts.shares, 0);
  for (const { tokens } of left) tokens.add((last += 1));
  return { seen, record, repeats, last, unlike };
}

/** The sales of one share that are, or may be, listed already. */
function repeatsOfShare<T extends ListedSale>(sales: { sale: T; facts: Facts }[], out: Map<T, Repeat>): void {
  const records = new Map<string, Seen<T>[]>();
  for (const { sale, facts } of sales) {
    const record = sale.savedAt ?? '';
    records.set(record, [...(records.get(record) ?? []), { sale, facts, typed: sale.savedAt === null, tokens: new Set() }]);
  }
  let seen: Seen<T>[] = [];
  let last = 0;
  // The last saved first, and what was typed at the end.
  for (const [, record] of [...records].sort(([a], [b]) => b.localeCompare(a))) {
    // Two edited sales can add up to a third by chance, and a part can have its order's price. The reading that explains
    // more of the record is the one taken.
    const inParts = compared(seen, record, last, true);
    const inPairs = inParts.unlike > 0 ? compared(seen, record, last, false) : inParts;
    const best = inPairs.unlike < inParts.unlike ? inPairs : inParts;
    for (const [sale, repeat] of best.repeats) out.set(sale, repeat);
    seen = [...best.seen, ...best.record];
    last = best.last;
  }
}

/** The sales that are, or may be, listed already. A sale that is in the answer is not counted. */
export function repeatedSales<T extends ListedSale>(sales: T[]): Map<T, Repeat> {
  const out = new Map<T, Repeat>();
  const shares = new Map<string, { sale: T; facts: Facts }[]>();
  for (const sale of sales) {
    const facts = factsOf(sale);
    if (facts) shares.set(shareOf(sale), [...(shares.get(shareOf(sale)) ?? []), { sale, facts }]);
  }
  for (const ofShare of shares.values()) repeatsOfShare(ofShare, out);
  return out;
}
