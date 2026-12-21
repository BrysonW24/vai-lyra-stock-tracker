/**
 * Plain words for a calendar row and the event it opens, as explore-calendar.html writes them: the
 * ticker, "Adobe · Software" and "Earnings"; or the event's name and "Economy · Federal Reserve".
 * Words only: every date, time and title is the stored one, and a missing part is left out, never guessed.
 */
import { macroEventMeta, namesItsCompany, type CalendarEvent, type EventType } from '@/lib/calendar';
import { companyLine } from '@/lib/group-names';

/** The kinds as the chips and the Show sheet list them. */
export const TYPES: Record<EventType, string> = {
  earnings: 'Earnings', macro: 'Economy', ipo: 'Listings', conference: 'Conferences',
  product_launch: 'Product launches', investor_day: 'Investor days', options_expiry: 'Options expiry',
};

/** One event's kind, at the end of its row. */
export const KIND: Record<EventType, string> = {
  earnings: 'Earnings', macro: 'Economy', ipo: 'Listing', conference: 'Conference',
  product_launch: 'Product launch', investor_day: 'Investor day', options_expiry: 'Options expiry',
};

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

/** Where the calendar came from and the day it was read: "Finnhub calendar, read Sat 19 Dec". */
export function readWords(name: string | undefined, day: string): string {
  const source = name?.startsWith('Finnhub') ? 'Finnhub calendar' : name;
  return source ? `${source}, read ${day}` : `Calendar read ${day}`;
}
