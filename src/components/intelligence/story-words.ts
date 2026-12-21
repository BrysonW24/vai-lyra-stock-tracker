/**
 * The words and addresses the news feed and an opened story share. Plain functions, so the feed (a client
 * component) and the story page (a server component) say a day, a time and a name the same way.
 */
import { companyLine, knownGroupName } from '@/lib/group-names';
import { DEFAULT_DAY_ZONE, localDayIso } from '@/lib/local-day';
import { clockIn } from '@/lib/timezone';

/** A day is a calendar day in the reader's zone; its name is read at noon UTC so no zone moves it. */
const DAY = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "Thursday 11 Dec" for a day key (YYYY-MM-DD). */
export const dayName = (key: string): string => DAY.format(new Date(`${key}T12:00:00Z`));

/** "11 Dec" for a day key. */
export const shortDay = (key: string): string => dayName(key).replace(/^\S+ /, '');

/** When something happened, in the reader's own zone: "9:30am". Empty when the time cannot be read. */
export function timeOf(stamp: string, zone: string = DEFAULT_DAY_ZONE): string {
  const at = new Date(stamp);
  if (!Number.isFinite(at.getTime())) return '';
  try {
    return clockIn(at, zone);
  } catch {
    return '';
  }
}

/** "12 Dec, 9:22am" in the reader's zone: the day alone when the time cannot be read, nothing for a bad stamp. */
export function readWords(stamp: string, zone: string = DEFAULT_DAY_ZONE): string {
  const at = new Date(stamp);
  if (!Number.isFinite(at.getTime())) return '';
  const day = shortDay(localDayIso(at, zone));
  const time = timeOf(stamp, zone);
  return time ? `${day}, ${time}` : day;
}

/** The address word that says a story was opened from its name's own page (?name=NVDA&from=ticker). */
export const FROM_TICKER = 'ticker';

/**
 * One story, opened on its own page. The name the feed was on rides along (?name=NVDA), so the story's back
 * arrow returns to that name's stories, and Show all (?names=all) keeps it. Opened from the name's own page
 * (`fromTicker`), the arrow returns there instead.
 */
export function storyHref(id: string, name?: string | null, allNames = false, fromTicker = false): string {
  const query = new URLSearchParams();
  if (name) query.set('name', name);
  if (name && fromTicker) query.set('from', FROM_TICKER);
  if (allNames) query.set('names', 'all');
  const rest = query.toString();
  return `/intelligence/${encodeURIComponent(id)}${rest ? `?${rest}` : ''}`;
}

/**
 * One name from the address, written as a ticker is: letters, digits, a dot or a dash. Anything else is no
 * name. A name given twice (?name=A&name=B) is read as its first.
 */
export function oneName(value: string | readonly string[] | null | undefined): string | null {
  const name = (typeof value === 'string' ? value : value?.[0])?.trim().toUpperCase();
  return name && /^[A-Z0-9][A-Z0-9.-]{0,11}$/.test(name) ? name : null;
}

/** The feed with only the stories on one name. */
export const nameHref = (symbol: string): string => `/intelligence?name=${encodeURIComponent(symbol)}`;

/** "1 name", "15 names". */
export const namesWord = (count: number): string => `${count} ${count === 1 ? 'name' : 'names'}`;

/**
 * Each listed name's second line, "NVIDIA · Semiconductors": the company, then its group where the worker
 * knows one. A later list wins, so the live names can follow the catalogue the app ships.
 */
export function nameLines(...lists: ReadonlyArray<ReadonlyArray<{ symbol: string; companyName?: string | null; category?: string | null }>>): Record<string, string> {
  const lines: Record<string, string> = {};
  for (const list of lists) {
    for (const { symbol, companyName, category } of list) {
      const line = companyLine(companyName && companyName !== symbol ? companyName : null, knownGroupName(category));
      if (line) lines[symbol] = line;
    }
  }
  return lines;
}
