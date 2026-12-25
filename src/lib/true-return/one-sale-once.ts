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

interface Facts {
  day: string;
  shares: string;
  price: string;
}

/** Null when the words are not a fingerprint's: such a sale is compared with nothing. */
function factsOf({ fingerprint }: ListedSale): Facts | null {
  const [day, , , shares, price, nth] = fingerprint.split('|');
  return nth && Number.isFinite(Date.parse(day)) ? { day, shares, price } : null;
}
const shareOf = ({ fingerprint }: ListedSale) => fingerprint.split('|')[1] ?? '';

/** Saving has compared the saved ones already, so two that only look alike were both in one file. */
function isSame(older: ListedSale, newer: ListedSale): boolean {
  if (older.savedAt === null) return alike(older.fingerprint, newer.fingerprint);
  return !(older.tradeNumber && newer.tradeNumber) && older.fingerprint === newer.fingerprint;
}

/**
 * How likely two are one sale: 0 for not, and 3 for the most. Two of the three facts agree, and between two saved sales
 * the days are near or the purchase is the same. A typed sale is allowed more: its price may be rough, a file that has
 * a sale that day should have it too, and one typed with no day was made then or before.
 */
function likeness(older: ListedSale, newer: ListedSale): number {
  const typed = older.savedAt === null;
  if (older.tradeNumber && newer.tradeNumber) return 0;
  const [a, b] = [factsOf(older), factsOf(newer)];
  if (!a || !b || alike(older.fingerprint, newer.fingerprint)) return 0;
  const count = roundsTo(a.shares, b.shares);
  const price = roundsTo(a.price, b.price);
  const days = Math.abs(Date.parse(a.day) - Date.parse(b.day)) / 86_400_000;
  if (days === 0) return count || price ? 2 : typed ? 1 : 0;
  const before = typed && !!older.dayNotGiven && b.day < a.day;
  if (count && price) return days <= DAYS_APART || before || (!typed && !!older.from && older.from === newer.from) ? 3 : 0;
  return (count && typed && days <= DAYS_APART) || ((count || price) && before) ? 1 : 0;
}

/** One order as a whole in one record and in parts in the other: the same count on the same day. */
function inParts<T extends ListedSale>(older: T[], newer: T[]): { sales: T[]; of: T[] }[] {
  const on = (sales: T[]) => {
    const days = new Map<string, T[]>();
    for (const sale of sales) {
      const day = factsOf(sale)?.day;
      if (day) days.set(day, [...(days.get(day) ?? []), sale]);
    }
    return days;
  };
  const total = (sales: T[]) => String(Number(sales.reduce((sum, sale) => sum + Number(factsOf(sale)!.shares), 0).toFixed(6)));
  const others = on(newer);
  return [...on(older)].flatMap(([day, sales]) => {
    const of = others.get(day);
    if (!of || of.length === sales.length || [...sales, ...of].every(({ tradeNumber }) => tradeNumber)) return [];
    return roundsTo(total(sales), total(of)) ? [{ sales, of }] : [];
  });
}

/** The sales that are, or may be, listed already. A sale that is in the answer is not counted. */
export function repeatedSales<T extends ListedSale>(sales: T[]): Map<T, Repeat> {
  const out = new Map<T, Repeat>();
  const shares = new Map<string, T[]>();
  for (const sale of sales) if (factsOf(sale)) shares.set(shareOf(sale), [...(shares.get(shareOf(sale)) ?? []), sale]);
  for (const ofShare of shares.values()) {
    const records = new Map<string, T[]>();
    for (const sale of ofShare) records.set(sale.savedAt ?? '', [...(records.get(sale.savedAt ?? '') ?? []), sale]);
    const seen: T[] = [];
    // The last saved first, and what was typed at the end.
    for (const [, record] of [...records].sort(([a], [b]) => b.localeCompare(a))) {
      let left = record;
      // The sales of one record are all different, so each one seen can be only one of them.
      const taken = new Set<T>();
      const mark = (repeat: Repeat, found: T[], of: T[]) => {
        for (const sale of found) out.set(sale, repeat);
        for (const sale of of) taken.add(sale);
        left = left.filter((sale) => !found.includes(sale));
      };
      const free = () => seen.filter((sale) => !taken.has(sale));
      // The surest first, so that a looser match does not use one up.
      for (const sale of record) {
        const found = seen.find((other) => !taken.has(other) && isSame(sale, other));
        if (found) mark('same', [sale], [found]);
      }
      for (const { sales: parts, of } of inParts(left, free().filter((sale) => !out.has(sale)))) mark('perhaps', parts, of);
      // One already set aside still stands for the sale that counts, so what is like it is a repeat too.
      for (const least of [3, 2, 1]) {
        for (const sale of left) {
          const found = free().find((other) => likeness(sale, other) >= least);
          if (found) mark('perhaps', [sale], [found]);
        }
      }
      seen.push(...record);
    }
  }
  return out;
}
