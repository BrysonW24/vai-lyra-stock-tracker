import type { DatedItem } from '@/components/tickers/where-a-dot-sits';
import { formatSessionDay } from '@/lib/format';
import { localDayIso } from '@/lib/local-day';
import type { SourcedReason } from '@/lib/ingestion/sourced-reasons';
import type { WatchReason } from '@/lib/watch-reasons';

/**
 * "What is new" on the stock page (mockups/ticker-v3.html, frame 1f), for the kinds main reads by name
 * today: an insider's open-market purchase (SEC Form 4), a US government contract award (USAspending), the
 * company's latest results (SEC company facts, ./results-item.ts) and its deals and funding (SEC's list of its filings, ./filed-items.ts). The first two come from one read,
 * `readSourcedReasons`; this turns what it returns into the drawn rows and into
 * the two reasons the "Why it is one to watch" card adds.
 *
 * Rules the drawing sets, kept here:
 * - an insider is named by role class only (an officer, a director, a large owner), never by name or title;
 * - a US contract's figure is the money committed so far, so it always reads "so far" with the day it was read, never "worth";
 * - a figure that is not known is left out, never written as a zero;
 * - a date is worded as what it is: the day a contract was signed, the day its work starts, the day an
 *   insider traded, or the day a filing was made;
 * - no row and no reason says the price moved because of the item.
 */

type InsiderBuy = Extract<SourcedReason, { kind: 'insider_buy' }>;

export type AwardReason = Extract<SourcedReason, { kind: 'gov_award' }>;
export type NewReason = InsiderBuy | AwardReason;

/** One row under "What is new", newest first. */
export interface NewItem {
  /** Steady across reads, so a list keeps its rows: the kind, the day and the source link. */
  id: string;
  kind: 'insider' | 'contract' | 'results' | 'deal' | 'funding';
  title: string;
  /** Fewer words for its dot on the price line ("US Army contract"). Absent when the title is short enough. */
  short?: string;
  /** A contract's own words for what was bought, as its record wrote them. Absent when it says nothing. */
  purpose?: string;
  /** "Insider · 10 Dec", "Contract · US Army · 11 Sep", "Contract · US Army · work from 11 Sep", "Results to 30 Sep · filed 12 Nov". */
  meta: string;
  /** "US$1.0m". Absent when the source gave no amount. */
  value?: string;
  /** With the value: "so far, read 24 Dec" on a US contract. */
  valueNote?: string;
  /** The filing or the award, on its source's own site. */
  href: string;
  /** The day the row is ordered by (YYYY-MM-DD). */
  day: string;
  /**
   * What is known of the item's time, for the rule that places its dot on the price line. Null for a contract
   * dated by the day its work starts: the day it was signed is not known, so it has a row and no dot.
   */
  dated: DatedItem | null;
}

const BUYER: Record<InsiderBuy['role'], string> = {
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
export const dayWords = (day: string) => formatSessionDay(day).replace(/^\S+ /, '');

/** "read 24 Dec", the Sydney day, as the page's other cards give it: a running total is only true to the day it was read. */
const readWords = (readAt: string) => `read ${dayWords(localDayIso(new Date(readAt)))}`;

function insiderRow(reason: InsiderBuy): NewItem {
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

/**
 * What was bought leads, in the record's own words, and the buyer goes on the small line under it. A record with no
 * words of its own leads with the buyer instead.
 */
function contractRow(reason: AwardReason): NewItem {
  const value = usdShort(reason.amountUsd);
  const purpose = reason.purpose?.trim();
  const started = reason.dateIs === 'started';
  // Beside a buyer the small line can wrap, and the day stays in one piece.
  const day = dayWords(reason.date);
  return {
    id: `contract:${reason.date}:${reason.sourceUrl}`,
    kind: 'contract',
    title: purpose || reason.agency,
    short: `${reason.agency} contract`,
    ...(purpose ? { purpose } : {}),
    meta: `Contract · ${purpose ? `${reason.agency} · ` : ''}${started ? 'work from ' : ''}${purpose ? day.replace(' ', '\u00a0') : day}`,
    ...(value ? { value, valueNote: `so far, ${readWords(reason.readAt)}` } : {}),
    href: reason.sourceUrl,
    day: reason.date,
    dated: started ? null : { kind: 'event', day: reason.date },
  };
}

/** The rows for one name, newest first, its latest results and its deals and funding among them. Two items of one day keep the order the reads gave them. */
export function whatIsNew(reasons: readonly NewReason[] | null | undefined, results: NewItem | null = null, filed: readonly NewItem[] = []): NewItem[] {
  return [...(reasons ?? []).map((reason) => (reason.kind === 'insider_buy' ? insiderRow(reason) : contractRow(reason))), ...(results ? [results] : []), ...filed]
    .map((row, index) => ({ row, index }))
    .sort((a, b) => b.row.day.localeCompare(a.row.day) || a.index - b.index)
    .map(({ row }) => row);
}

/** Who the rows came from, for the page's source line: each source that has a row, and no other. */
export function sourcesOf(items: readonly NewItem[]): string[] {
  return [
    ...(items.some((item) => item.kind !== 'contract') ? ['Filings: SEC'] : []),
    ...(items.some((item) => item.kind === 'contract') ? ['Contracts: USAspending'] : []),
  ];
}

/**
 * The reasons a contract and an insider's purchase add to "Why it is one to watch", each with its amount
 * ("An officer bought US$1.0m on 10 Dec", "Department of Defense contract, US$48m so far (read 24 Dec), signed 11 Sep") and its day, on
 * the chip itself: a figure with its date only in the spoken form had none for a reader who sees it. One of each kind at most,
 * the newest, so two purchases are never added up into a figure no filing states. The read has already kept
 * only a purchase of the last 30 days and an award of the last 120.
 */
export function sourcedWatchReasons(reasons: readonly NewReason[] | null | undefined): WatchReason[] {
  const newest = [...(reasons ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  const award = newest.find((r): r is AwardReason => r.kind === 'gov_award');
  const buy = newest.find((r): r is InsiderBuy => r.kind === 'insider_buy');
  const out: WatchReason[] = [];
  if (award) {
    const amount = usdShort(award.amountUsd);
    const dated = `${award.dateIs === 'started' ? 'work from' : 'signed'} ${dayWords(award.date)}`;
    out.push({
      // The chip is what a sighted reader gets: it says the day too, not only the spoken form.
      short: `${award.agency} contract${amount ? `, ${amount} so far (${readWords(award.readAt)})` : ''}, ${dated}`,
      // No "A" before the agency: some need "An".
      long: `${award.agency} contract, ${dated}${amount ? `, ${amount} committed so far, ${readWords(award.readAt)}` : ''}`,
      from: `Award record · ${award.dateIs === 'started' ? 'work from ' : ''}${dayWords(award.date)}`,
    });
  }
  if (buy) {
    const amount = usdShort(buy.valueUsd);
    const when = `${buy.dateIs === 'traded' ? 'on' : 'in a filing of'} ${dayWords(buy.date)}`;
    out.push({
      short: amount ? `${BUYER[buy.role]} bought ${amount} ${when}` : `${BUYER[buy.role]} bought shares ${when}`,
      long: amount ? `${BUYER[buy.role]} bought ${amount} of shares ${when}` : `${BUYER[buy.role]} bought shares ${when}`,
      from: `SEC filing · ${buy.dateIs === 'traded' ? 'bought' : 'filed'} ${dayWords(buy.date)}`,
    });
  }
  return out;
}
