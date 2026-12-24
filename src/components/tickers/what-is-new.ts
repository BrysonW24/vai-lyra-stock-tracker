import type { DatedItem } from '@/components/tickers/where-a-dot-sits';
import { formatSessionDay } from '@/lib/format';
import type { SourcedReason } from '@/lib/ingestion/sourced-reasons';
import type { WatchReason } from '@/lib/watch-reasons';

/**
 * "What is new" on the stock page (mockups/ticker-v3.html, frame 1f), for the two kinds main reads by name
 * today: an insider's open-market purchase (SEC Form 4) and a US government contract award (USAspending).
 * Both come from one read, `readSourcedReasons`; this turns what it returns into the drawn rows and into
 * the two reasons the "Why it is one to watch" card adds.
 *
 * Rules the drawing sets, kept here:
 * - an insider is named by role class only (an officer, a director, a large owner), never by name or title;
 * - a US contract's figure is the money committed so far, so it always reads "so far", never "worth";
 * - a figure that is not known is left out, never written as a zero;
 * - no row and no reason says the price moved because of the item.
 */

/** One row under "What is new", newest first. */
export interface NewItem {
  /** Steady across reads, so a list keeps its rows: the kind, the day and the source link. */
  id: string;
  kind: 'insider' | 'contract';
  title: string;
  /** "Insider · 10 Dec", "Contract · 11 Sep". */
  meta: string;
  /** "US$1.0m". Absent when the source gave no amount. */
  value?: string;
  /** Under the value: "so far" on a US contract. */
  valueNote?: string;
  /** The filing or the award, on its source's own site. */
  href: string;
  /** The day the row is ordered by (YYYY-MM-DD). */
  day: string;
  /** What is known of the item's time, for the rule that places its dot on the price line. */
  dated: DatedItem;
}

const BUYER: Record<Extract<SourcedReason, { kind: 'insider_buy' }>['role'], string> = {
  officer: 'An officer',
  director: 'A director',
  'large owner': 'A large owner',
};

/**
 * US dollars in the drawing's short words: "US$1.0m", "US$48m", "US$330k", "US$2.2bn", "US$850". Rounded
 * first and the unit picked after, so 999,600 is "US$1.0m" and never "US$1000k". Null for a figure that is
 * not a positive number.
 */
export function usdShort(amount: number | null | undefined): string | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null;
  const sized = (value: number, unit: string) => `US$${value < 9.95 ? value.toFixed(1) : String(Math.round(value))}${unit}`;
  if (amount >= 999_500_000) return sized(amount / 1_000_000_000, 'bn');
  if (amount >= 999_500) return sized(amount / 1_000_000, 'm');
  if (amount >= 1_000) return `US$${Math.round(amount / 1_000)}k`;
  return `US$${Math.round(amount)}`;
}

/** "10 Dec": a calendar day as its source wrote it, with no zone change. Empty when it is not a day. */
const dayWords = (day: string) => formatSessionDay(day).replace(/^\S+ /, '');

function insiderRow(reason: Extract<SourcedReason, { kind: 'insider_buy' }>): NewItem {
  const value = usdShort(reason.valueUsd);
  const traded = reason.dateIs === 'traded';
  return {
    id: `insider:${reason.date}:${reason.sourceUrl}`,
    kind: 'insider',
    title: `${BUYER[reason.role]} bought shares`,
    // A filing with no trade date is dated by the day it was filed, and the row says so.
    meta: `Insider · ${traded ? '' : 'filed '}${dayWords(reason.date)}`,
    ...(value ? { value } : {}),
    href: reason.sourceUrl,
    day: reason.date,
    // The trade has its own date. A filing day is a day something was published, with no time kept.
    dated: traded ? { kind: 'event', day: reason.date } : { kind: 'published', day: reason.date },
  };
}

function contractRow(reason: Extract<SourcedReason, { kind: 'gov_award' }>): NewItem {
  const value = usdShort(reason.amountUsd);
  return {
    id: `contract:${reason.date}:${reason.sourceUrl}`,
    kind: 'contract',
    title: reason.agency,
    meta: `Contract · ${dayWords(reason.date)}`,
    ...(value ? { value, valueNote: 'so far' } : {}),
    href: reason.sourceUrl,
    day: reason.date,
    dated: { kind: 'event', day: reason.date },
  };
}

/** The rows for one name, newest first. Two items of one day keep the order the read gave them. */
export function whatIsNew(reasons: readonly SourcedReason[] | null | undefined): NewItem[] {
  return (reasons ?? [])
    .map((reason) => (reason.kind === 'insider_buy' ? insiderRow(reason) : contractRow(reason)))
    .map((row, index) => ({ row, index }))
    .sort((a, b) => b.row.day.localeCompare(a.row.day) || a.index - b.index)
    .map(({ row }) => row);
}

/**
 * The reasons a contract and an insider's purchase add to "Why it is one to watch", each with its amount
 * ("An officer bought US$1.0m", "Department of Defense contract, US$48m so far"). One of each kind at most,
 * the newest, so two purchases are never added up into a figure no filing states. The read has already kept
 * only a purchase of the last 30 days and an award of the last 120.
 */
export function sourcedWatchReasons(reasons: readonly SourcedReason[] | null | undefined): WatchReason[] {
  const newest = [...(reasons ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  const award = newest.find((r): r is Extract<SourcedReason, { kind: 'gov_award' }> => r.kind === 'gov_award');
  const buy = newest.find((r): r is Extract<SourcedReason, { kind: 'insider_buy' }> => r.kind === 'insider_buy');
  const out: WatchReason[] = [];
  if (award) {
    const amount = usdShort(award.amountUsd);
    out.push({
      short: `${award.agency} contract${amount ? `, ${amount} so far` : ''}`,
      long: `A ${award.agency} contract, signed ${dayWords(award.date)}${amount ? `, with ${amount} committed so far` : ''}`,
    });
  }
  if (buy) {
    const amount = usdShort(buy.valueUsd);
    const when = `${buy.dateIs === 'traded' ? 'on' : 'in a filing of'} ${dayWords(buy.date)}`;
    out.push({
      short: amount ? `${BUYER[buy.role]} bought ${amount}` : `${BUYER[buy.role]} bought shares`,
      long: amount ? `${BUYER[buy.role]} bought ${amount} of shares ${when}` : `${BUYER[buy.role]} bought shares ${when}`,
    });
  }
  return out;
}
