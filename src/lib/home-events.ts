import { CATALYSTS, CATALYSTS_CURATED_AS_OF, type Catalyst, type CatalystCategory, type DateConfidence } from '@/lib/catalysts';
import type { CalendarEvent } from '@/lib/calendar';
import { dayLabel, localDayIso } from '@/lib/local-day';

/** How far ahead "this week" reads: today and the next six days. */
export const EVENT_WINDOW_DAYS = 7;
/** A hand-kept list older than this says so, whenever a row from it is on screen. */
export const EVENTS_STALE_AFTER_DAYS = 30;
/** Rows on Home; the whole list is on the calendar. */
export const EVENT_ROWS = 3;

const DAY_MS = 86_400_000;

/** Whole calendar days between two YYYY-MM-DD days. Both are dates, so no zone or clock shifts the answer. */
export function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / DAY_MS);
}

/** Where a row sits in the order: the reader's own names, then the other scanned names, then the hand-kept list. */
export type EventSource = 'mine' | 'scanned' | 'list';

export interface HomeEvent {
  id: string;
  title: string;
  symbol: string | null;
  /** "Earnings", "IPO", "Investor day" ... */
  kind: string;
  source: EventSource;
  /** Days from today (0 = today), counted in the reader's day, not the server's. */
  days: number;
  /** "Today", "Tomorrow" or "Wed 23 Dec". */
  when: string;
  /** Hand-kept rows only; a stored calendar row is dated. */
  confidence: DateConfidence | null;
}

export interface HomeEvents {
  /** Every event in the window in display order. */
  all: HomeEvent[];
  /** The rows Home draws. */
  shown: HomeEvent[];
  /** How old the hand-kept list is, in days. Only meaningful when a row from it is shown. */
  curatedDaysAgo: number;
  curatedOn: string;
  /** A row from the hand-kept list is on screen and the list is old enough to say so. */
  listAgeShown: boolean;
}

const CALENDAR_KIND: Partial<Record<CalendarEvent['type'], string>> = {
  earnings: 'Earnings',
  ipo: 'IPO',
  product_launch: 'Product launch',
  investor_day: 'Investor day',
  conference: 'Conference',
  options_expiry: 'Options expiry',
};

const LIST_KIND: Record<CatalystCategory, string> = {
  ipo: 'IPO',
  funding: 'Funding',
  earnings: 'Earnings',
  product: 'Product',
  launch: 'Launch',
  regulatory: 'Regulation',
  macro: 'Economy',
};

const RANK: Record<EventSource, number> = { mine: 0, scanned: 1, list: 2 };

/**
 * The dated events in the next seven days that Home draws, from the stored calendar (market-wide dates such as rate decisions
 * are the countdown card's, not this one) plus any hand-kept item still ahead. The reader's own names come first, then
 * the other scanned names, then the hand-kept list; the soonest first within each. Days are counted from the reader's
 * calendar day in a fixed zone, never the server clock, so the same event reads the same on the server and in the browser.
 */
export function homeEvents({
  now,
  zone,
  events,
  names,
  scanned,
  catalysts = CATALYSTS,
  curatedOn = CATALYSTS_CURATED_AS_OF,
}: {
  now: Date;
  zone?: string | null;
  events: CalendarEvent[];
  /** The reader's held and watched names. */
  names: string[];
  /** Every scanned name. */
  scanned: string[];
  catalysts?: Catalyst[];
  curatedOn?: string;
}): HomeEvents {
  const today = localDayIso(now, zone);
  const mine = new Set(names);
  const scan = new Set(scanned);
  const inWindow = (days: number) => days >= 0 && days < EVENT_WINDOW_DAYS;
  const whenOf = (days: number, date: string) => (days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : dayLabel(date));

  const fromCalendar = events.flatMap((event): HomeEvent[] => {
    const kind = CALENDAR_KIND[event.type];
    const days = daysBetween(today, event.date);
    if (!kind || !event.ticker || !inWindow(days)) return [];
    const source: EventSource | null = mine.has(event.ticker) ? 'mine' : scan.has(event.ticker) ? 'scanned' : null;
    if (!source) return [];
    return [{ id: event.id, title: event.title, symbol: event.ticker, kind, source, days, when: whenOf(days, event.date), confidence: null }];
  });
  const fromList = catalysts.flatMap((catalyst): HomeEvent[] => {
    const days = daysBetween(today, catalyst.date);
    if (!inWindow(days)) return [];
    return [{ id: catalyst.id, title: catalyst.title, symbol: null, kind: LIST_KIND[catalyst.category], source: 'list', days, when: whenOf(days, catalyst.date), confidence: catalyst.dateConfidence }];
  });
  const all = [...fromCalendar, ...fromList].sort((a, b) => RANK[a.source] - RANK[b.source] || a.days - b.days || a.title.localeCompare(b.title));
  const shown = all.slice(0, EVENT_ROWS);
  const curatedDaysAgo = Math.max(0, daysBetween(curatedOn, today));
  return { all, shown, curatedDaysAgo, curatedOn, listAgeShown: shown.some((event) => event.source === 'list') && curatedDaysAgo > EVENTS_STALE_AFTER_DAYS };
}
