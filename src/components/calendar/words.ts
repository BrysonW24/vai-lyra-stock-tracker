/**
 * Plain words for a calendar row and the event it opens, as explore-calendar.html writes them: the
 * ticker, "Adobe · Software" and "Earnings"; or the event's name and "Economy · Federal Reserve".
 * Words only: every date, time and title is the stored one, and a missing part is left out, never guessed.
 */
import { macroEventMeta, namesItsCompany, type CalendarEvent, type EventType } from '@/lib/calendar';
import { companyLine } from '@/lib/group-names';
import { dayLabel, localDayIso } from '@/lib/local-day';

/** The kinds by their chip and Show sheet names. */
export const TYPES: Record<EventType, string> = {
  earnings: 'Earnings', macro: 'Economy', ipo: 'Listings', conference: 'Conferences',
  product_launch: 'Product launches', investor_day: 'Investor days', options_expiry: 'Options expiry',
};

/** The Show sheet's order, as the render lists it: Listings last. */
export const SHEET_ORDER: readonly EventType[] = ['earnings', 'macro', 'conference', 'product_launch', 'investor_day', 'options_expiry', 'ipo'];

/** One event's kind, at the end of its row. */
export const KIND: Record<EventType, string> = {
  earnings: 'Earnings', macro: 'Economy', ipo: 'Listing', conference: 'Conference',
  product_launch: 'Product launch', investor_day: 'Investor day', options_expiry: 'Options expiry',
};

/** A market event's kind in a month cell, where a day is about 70px wide: the row's word, cut to fit. */
export const MONTH_WORD: Record<EventType, string> = { ...KIND, product_launch: 'Launch', options_expiry: 'Options' };

/** Each name the scan carries, with its company and group ("Adobe", "Software"). */
export type CalendarNames = Readonly<Record<string, { company?: string | null; group?: string | null }>>;

type Named = Pick<CalendarEvent, 'ticker' | 'title' | 'type'>;
const NOBODY: ReadonlySet<string> = new Set();
const QUARTER = /\bQ[1-4](?:\s+(?:FY\s?)?\d{4})?\b/;

/** The company's name: the scan's own, or the one a listing's title gives ("Figma IPO (FIG)"). */
export function companyOf(event: Named, names: CalendarNames): string | undefined {
  const company = event.ticker ? names[event.ticker]?.company : null;
  if (company && company !== event.ticker) return company;
  return event.type === 'ipo' ? /^(.+?) IPO \(/.exec(event.title)?.[1] : undefined;
}

/** The line under a company's ticker. A conference or a launch keeps its title there, since the row's kind alone would not say which. */
export function companyRowLine(event: Named, names: CalendarNames): string | undefined {
  if (event.type !== 'earnings' && event.type !== 'ipo') return event.title;
  const line = event.ticker ? companyLine(companyOf(event, names), names[event.ticker]?.group) : undefined;
  return line ?? (namesItsCompany(event, NOBODY) ? event.title : undefined);
}

/** The line under a date that belongs to no company: "Economy · Federal Reserve". */
export function marketRowLine(event: CalendarEvent): string {
  if (event.type === 'macro') return ['Economy', macroEventMeta(event)?.who].filter(Boolean).join(' · ');
  return event.type === 'options_expiry' ? 'Markets' : KIND[event.type];
}

/** The quarter a report covers, only when its stored title says so: "Q2 FY2026". */
export function quarterOf(event: Named): string | undefined {
  return event.type === 'earnings' ? QUARTER.exec(event.title)?.[0] : undefined;
}

/** The opened event's title: "Adobe earnings", never "ADBE Earnings" when the company is known. */
export function openedTitle(event: Named, names: CalendarNames): string {
  if (event.type !== 'earnings') return event.title;
  if (!namesItsCompany(event, NOBODY)) return `${companyOf(event, names) ?? event.ticker} earnings`;
  return event.title.replace(QUARTER, '').replace(/\s+/g, ' ').trim().replace(/ Earnings$/, ' earnings');
}

/** A stored description without its web addresses and its "Source:" sentence: the source line under it already links there. */
export function plainDescription(text: string): string {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.replace(/:?\s*(?:https?:\/\/)?(?:[a-z0-9-]+\.)+(?:com|gov|org|net|au)(?:\/[^\s]*?)?(?=[.,;)]?(?:\s|$))/gi, ''))
    .filter((sentence) => !/^Source:/i.test(sentence) && !/^(?:Statement)?[.:\s]*$/i.test(sentence))
    .join(' ');
}

/**
 * Where the dates listed came from: "Finnhub calendar, read Sat 19 Dec", the newest read among them, with ", and
 * published schedules" when some dates are from those. With only
 * published schedules listed, each schedule and the day it was checked: "RBA board meeting schedule, checked Mon 7
 * Dec". `updatedAt` is the calendar's own newest read, for a list with no source of its own to name.
 */
export function readWords(listed: readonly CalendarEvent[], updatedAt: string | null | undefined, zone: string): string {
  const sources = listed.flatMap(({ source }) => (source?.readAt && Number.isFinite(Date.parse(source.readAt)) ? [{ ...source, readAt: source.readAt }] : []));
  const [read] = sources.filter((source) => !source.dayOnly).sort((a, b) => Date.parse(b.readAt) - Date.parse(a.readAt));
  if (read) return `${read.name.startsWith('Finnhub') ? 'Finnhub calendar' : read.name}, read ${dayLabel(localDayIso(new Date(read.readAt), zone))}${sources.some((source) => source.dayOnly) ? ', and published schedules' : ''}`;
  // A checked day is a day with no time, stored at midnight UTC: it is that day in every zone.
  if (sources.length) return [...new Set(sources.map((source) => `${source.name}, checked ${dayLabel(source.readAt.slice(0, 10))}`))].join(' · ');
  const at = updatedAt ? new Date(updatedAt) : null;
  return at && Number.isFinite(at.getTime()) ? `Calendar read ${dayLabel(localDayIso(at, zone))}` : 'Event source read time not recorded';
}

/**
 * The one source line under an opened event, as the render writes it: "Finnhub earnings calendar". Finnhub's stored
 * name covers both of its calendars, so the event's own kind says which; any other source keeps its stored name.
 * Null when the event has no stored source.
 */
export function sourceWords(event: Pick<CalendarEvent, 'type' | 'source'>): string | null {
  const name = event.source?.name;
  if (!name) return null;
  if (!name.startsWith('Finnhub')) return name;
  return event.type === 'earnings' ? 'Finnhub earnings calendar' : event.type === 'macro' ? 'Finnhub economic calendar' : 'Finnhub calendar';
}
