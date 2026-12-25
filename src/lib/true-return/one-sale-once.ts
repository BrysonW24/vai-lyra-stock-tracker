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
/** Past this many tokens a further split of the same order is no longer followed part by part. */
const MOST_TOKENS = 2000;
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
   * What it stands for: a token for each counted sale, or for each piece of one that another record split. A sale set
   * aside stands for the ones that count, so what is like either is a repeat, and one record repeats a token once.
   */
  tokens: Set<number>;
  /** Not a repeat of one saved later. */
  counts: boolean;
  /** Set aside, or stood for, as a piece of an order that two records split differently. */
  split: boolean;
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

/** How far the price of these together is from this one, as a part of it. */
const priceApart = (paid: number, { shares, each }: Pick<Facts, 'shares' | 'each'>) => Math.abs(paid / (shares * each) - 1);
/** A sale and an edit of it are one, and so never two parts of an order. */
const allApart = <T extends ListedSale>(sales: Seen<T>[]) => {
  const tokens = sales.flatMap((sale) => [...sale.tokens]);
  return new Set(tokens).size === tokens.length;
};
const together = <T extends ListedSale>(sales: Seen<T>[]) => {
  const shares = sales.reduce((sum, { facts }) => sum + facts.shares, 0);
  return { shares, each: sales.reduce((sum, { facts }) => sum + facts.shares * facts.each, 0) / shares };
};
const byDay = <T extends ListedSale>(sales: Seen<T>[]) => {
  const days = new Map<number, Seen<T>[]>();
  for (const sale of sales) days.set(sale.facts.day, [...(days.get(sale.facts.day) ?? []), sale]);
  return [...days.values()];
};

/** The sales of one day that add up to this one order, at about its price. Null when none do. */
function partsOf<T extends ListedSale>(whole: Pick<Facts, 'shares' | 'each'>, sales: Seen<T>[]): Seen<T>[] | null {
  const best = { parts: null as Seen<T>[] | null, apart: PRICE_APART };
  for (const day of byDay(sales.filter(({ facts }) => facts.shares < whole.shares))) {
    day.sort((a, b) => b.facts.shares - a.facts.shares);
    const rest = day.map((_, i) => day.slice(i).reduce((sum, { facts }) => sum + facts.shares, 0));
    let tries = 0;
    const add = (from: number, need: number, paid: number, parts: Seen<T>[]) => {
      if (Math.abs(need) < 0.006 && parts.length > 1) {
        const apart = priceApart(paid, whole);
        if (apart <= best.apart && allApart(parts)) Object.assign(best, { parts, apart });
        return;
      }
      for (let i = from; i < day.length && rest[i] > need - 0.006 && tries < MOST_TRIES; i += 1) {
        const { shares, each } = day[i].facts;
        tries += 1;
        if (shares < need + 0.006) add(i + 1, need - shares, paid + shares * each, [...parts, day[i]]);
      }
    };
    add(0, whole.shares, 0, []);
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

type Pass = 'pairs' | 'days' | 'parts';
/** The ways one record is read, the most careful first. The one that explains more of it is taken: see `repeatsOfShare`. */
const READINGS: Pass[][] = [['days', 'parts', 'pairs'], ['pairs', 'days', 'parts'], ['parts', 'pairs', 'days']];

/** One record against those saved after it. The surest pairs are always made first, and the loosest last. */
function compared<T extends ListedSale>(before: Seen<T>[], own: Seen<T>[], from: number, passes: Pass[]): Compared<T> {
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
    older.counts = false;
    for (const token of tokens) taken.add(token);
    left = left.filter((sale) => sale !== older);
  };
  for (const sale of record) {
    const same = free().find((other) => isSame(sale, other));
    if (same) mark('same', sale, new Set(same.tokens));
  }

  /** These sales of the record are, together, those sales: each token is split so that each has a piece of every one. */
  const tie = (older: Seen<T>[], newer: Seen<T>[]) => {
    for (const sale of [...older, ...newer]) sale.split = true;
    const all = [...new Set(newer.flatMap(({ tokens }) => [...tokens]))];
    if (older.length === 1 || all.length * older.length > MOST_TOKENS) {
      for (const sale of older) mark('perhaps', sale, new Set(all));
      return;
    }
    const own = older.map((_, i) => (i === 0 ? all : all.map(() => (last += 1))));
    const pieces = new Map(all.map((token, i) => [token, own.map((tokens) => tokens[i])]));
    for (const { tokens } of seen) for (const token of [...tokens]) for (const piece of pieces.get(token) ?? []) tokens.add(piece);
    older.forEach((sale, i) => mark('perhaps', sale, new Set(own[i])));
  };
  const canBe = (older: Seen<T>[], newer: Seen<T>[]) => older.every((a) => newer.every((b) => !twoNumbers(a, b) && daysAgree(a, b)));

  /** Two records that split a day's orders differently: all that one has left of the day is all, or some, of the other's. */
  const inDays = () => {
    // Two saved sales that are the same in all three were both in one file, so neither is a piece of the other.
    const twins = (a: Seen<T>, sales: Seen<T>[]) => !a.typed && sales.some((b) => !b.typed && b.sale.fingerprint.replace(/\d+$/, '') === a.sale.fingerprint.replace(/\d+$/, ''));
    const counted = seen.filter(({ counts }) => counts);
    const saves = [...new Set(seen.map(({ sale }) => sale.savedAt))].map((save) => seen.filter(({ sale }) => sale.savedAt === save));
    for (const list of [counted, ...saves]) {
      for (const all of byDay(list)) {
        for (const day of byDay(left)) {
          const newer = all.filter((sale) => ![...sale.tokens].some((token) => taken.has(token)) && !twins(sale, day));
          const older = day.filter((sale) => left.includes(sale) && !twins(sale, all));
          if (!newer.length || !older.length || newer.length + older.length < 3 || !allApart(newer)) continue;
          const [was, is] = [together(older), together(newer)];
          if (Math.abs(was.shares - is.shares) < 0.006) {
            if (canBe(older, newer) && priceApart(was.shares * was.each, is) <= PRICE_APART) tie(older, newer);
            continue;
          }
          const some = was.shares > is.shares
            ? partsOf(is, older.filter((sale) => canBe([sale], newer)))
            : partsOf(was, free().filter((sale) => canBe(older, [sale]) && !twins(sale, day)));
          if (some) tie(...((was.shares > is.shares ? [some, newer] : [older, some]) as [Seen<T>[], Seen<T>[]]));
        }
      }
    }
  };

  const inParts = () => {
    for (const whole of left) {
      const parts = partsOf(whole.facts, free().filter((part) => canBe([whole], [part])));
      if (parts) tie([whole], parts);
    }
    for (const whole of free()) {
      if ([...whole.tokens].some((token) => taken.has(token))) continue;
      const parts = partsOf(whole.facts, left.filter((part) => canBe([part], [whole])));
      if (parts) tie(parts, [whole]);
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
  for (const pass of passes) {
    if (pass === 'pairs') pairUp(2);
    else if (pass === 'days') inDays();
    else inParts();
  }
  pairUp(1);
  const unlike = left.reduce((sum, { facts }) => sum + facts.shares, 0);
  for (const { tokens } of left) tokens.add((last += 1));
  return { seen, record, repeats, last, unlike };
}

/**
 * A sale kept from an earlier file is not kept again from a later one, so what a later file kept can be less than it
 * listed. With three or more records that split one order differently, the pieces may then not add up, and too much
 * would count. No record lists more than was sold, so there the fullest one alone counts, the last saved of equals.
 */
function fullestOnly<T extends ListedSale>(seen: Seen<T>[], out: Map<T, Repeat>): void {
  for (const day of byDay(seen)) {
    day.sort((a, b) => a.facts.each - b.facts.each);
    const prices: Seen<T>[][] = [];
    for (const sale of day) {
      const near = prices[prices.length - 1];
      if (near && sale.facts.each <= near[near.length - 1].facts.each * (1 + PRICE_APART)) near.push(sale);
      else prices.push([sale]);
    }
    for (const order of prices) {
      const records = new Map<string, Seen<T>[]>();
      for (const one of order) records.set(one.sale.savedAt ?? '', [...(records.get(one.sale.savedAt ?? '') ?? []), one]);
      if (records.size < 3 || !order.some(({ split }) => split) || order.some(({ sale }) => sale.tradeNumber !== null)) continue;
      const [[, fullest]] = [...records].sort(([a, x], [b, y]) => {
        const more = together(y).shares - together(x).shares;
        return Math.abs(more) < 0.006 ? b.localeCompare(a) : more;
      });
      if (together(order.filter(({ sale }) => !out.has(sale))).shares < together(fullest).shares + 0.006) continue;
      for (const one of order) {
        if (fullest.includes(one)) out.delete(one.sale);
        else if (!out.has(one.sale)) out.set(one.sale, 'perhaps');
      }
    }
  }
}

/** The sales of one share that are, or may be, listed already. */
function repeatsOfShare<T extends ListedSale>(sales: { sale: T; facts: Facts }[], out: Map<T, Repeat>): void {
  const records = new Map<string, Seen<T>[]>();
  for (const { sale, facts } of sales) {
    const record = sale.savedAt ?? '';
    records.set(record, [...(records.get(record) ?? []), { sale, facts, typed: sale.savedAt === null, tokens: new Set(), counts: true, split: false }]);
  }
  let seen: Seen<T>[] = [];
  let last = 0;
  // The last saved first, and what was typed at the end.
  for (const [, record] of [...records].sort(([a], [b]) => b.localeCompare(a))) {
    // Two edited sales can add up to a third by chance, and a part can have its order's price. The reading that explains
    // more of the record is the one taken.
    let best = compared(seen, record, last, READINGS[0]);
    for (const passes of READINGS.slice(1)) {
      if (best.unlike === 0) break;
      const other = compared(seen, record, last, passes);
      if (other.unlike < best.unlike - 1e-6) best = other;
    }
    for (const [sale, repeat] of best.repeats) out.set(sale, repeat);
    seen = [...best.seen, ...best.record];
    last = best.last;
  }
  fullestOnly(seen, out);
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
