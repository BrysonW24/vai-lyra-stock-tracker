/**
 * "News against usual": how many stories named a company this week, against that company's own usual week
 * (mockups/news-against-usual-v3.html). A count, never a verdict: nothing here reads a story's tone.
 *
 * Only the feeds in counted-feeds.json are counted, and only companies on the themes' list that are listed in the
 * United States: the worker (workers/scout/company_days.py) looks for no other name, so any other name is "not
 * counted", never nought. A week is seven days ending on the last day every counted feed was read and counted. A week
 * with a day any feed was not read is a gap: it has no figure and does not count towards the usual. The usual is the
 * middle of the 12 weeks before this one, and with fewer than 12 counted there is none, and so no mark.
 */
import feeds from './counted-feeds.json';
import themeCompanies from '@/lib/generated/theme-companies.json';

export const WEEKS_FOR_USUAL = 12;
/** The row mark shows only from this many times the usual, and at least this many stories. */
export const MARK_TIMES = 3;
export const MARK_STORIES = 5;
/** A count last made more than this many days ago is not shown as this week's. */
export const STALE_AFTER_DAYS = 3;
/** How far back the reader asks for rows: this week, the 12 before it, and room for the stale days. */
export const DAYS_READ = (WEEKS_FOR_USUAL + 1) * 7 + STALE_AFTER_DAYS + 1;

const ALL_FEEDS = 'all';
const COUNTED_FEEDS: readonly { id: string; name: string }[] = feeds;
const COUNTED_SYMBOLS = new Set((themeCompanies as { symbol: string }[]).map((company) => company.symbol.toUpperCase()).filter((symbol) => !symbol.includes('.')));

/** One feed's day, or the day's total (`source` "all"), as scout_company_days holds it. */
export type CompanyDay = { day: string; source: string; companies: Record<string, number>; lists: string };

/** Whether stories are counted for this name at all. */
export const isCounted = (symbol: string) => COUNTED_SYMBOLS.has(symbol.toUpperCase());

/** One week of the 13 drawn, oldest first: the day it ends and its stories, null for a gap. */
export type NewsWeek = { to: string; count: number | null };

export type NewsRead =
  | { state: 'not-counted' }
  /** Nothing was counted in the last few days, or ever. `lastCounted` is the last whole day, where there is one. */
  | { state: 'stale'; lastCounted: string | null }
  | {
      state: 'counted';
      /** The day this week ends on. */
      to: string;
      /** This week's stories; null when one of its seven days was not read, with how many were. */
      count: number | null;
      daysRead: number;
      /** The middle of the 12 weeks before; null with fewer than 12 counted. */
      usual: number | null;
      weeksCounted: number;
      /** The first day counted, of the days read: said with "no usual yet". */
      began: string | null;
      /** The first day a usual can exist: 13 whole weeks from `began`. Null once that day has passed. */
      usualFrom: string | null;
      weeks: NewsWeek[];
      /** The feeds that carried this week's stories, by their short names. */
      feeds: string[];
    };

const DAY = 86_400_000;
const back = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) - days * DAY).toISOString().slice(0, 10);

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(mid)]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** `today` is the UTC day, as the worker counts by UTC days of publication. */
export function newsAgainstUsual(symbol: string, rows: readonly CompanyDay[], today: string): NewsRead {
  const name = symbol.toUpperCase();
  if (!isCounted(name)) return { state: 'not-counted' };
  // Two versions of the lists are never added together: only days counted like the newest one are read.
  const newest = rows.filter((row) => row.source === ALL_FEEDS).reduce<CompanyDay | null>((last, row) => (last && last.day >= row.day ? last : row), null);
  const held = new Map(rows.filter((row) => row.lists === newest?.lists).map((row) => [`${row.day} ${row.source}`, row]));
  const whole = (day: string) => held.has(`${day} ${ALL_FEEDS}`) && COUNTED_FEEDS.every((feed) => held.has(`${day} ${feed.id}`));
  const storiesOn = (day: string, source: string) => held.get(`${day} ${source}`)?.companies[name] ?? 0;

  let to: string | null = null;
  for (let ago = 0; ago <= DAYS_READ && to === null; ago += 1) if (whole(back(today, ago))) to = back(today, ago);
  if (to === null || to < back(today, STALE_AFTER_DAYS)) return { state: 'stale', lastCounted: to };

  const daysOf = (week: number) => Array.from({ length: 7 }, (_, day) => back(to, week * 7 + day));
  const weeks: NewsWeek[] = Array.from({ length: WEEKS_FOR_USUAL + 1 }, (_, place) => {
    const days = daysOf(WEEKS_FOR_USUAL - place);
    return { to: days[0]!, count: days.every(whole) ? days.reduce((sum, day) => sum + storiesOn(day, ALL_FEEDS), 0) : null };
  });
  const before = weeks.slice(0, WEEKS_FOR_USUAL).flatMap((week) => (week.count === null ? [] : [week.count]));
  const thisWeek = daysOf(0);
  let began: string | null = null;
  for (let ago = DAYS_READ; ago >= 0 && began === null; ago -= 1) if (whole(back(today, ago))) began = back(today, ago);
  const firstUsual = began === null ? null : back(began, -((WEEKS_FOR_USUAL + 1) * 7 - 1));
  return {
    state: 'counted',
    to,
    count: weeks[WEEKS_FOR_USUAL]!.count,
    daysRead: thisWeek.filter(whole).length,
    usual: before.length === WEEKS_FOR_USUAL ? median(before) : null,
    weeksCounted: before.length,
    began,
    usualFrom: firstUsual !== null && firstUsual > to ? firstUsual : null,
    weeks,
    feeds: COUNTED_FEEDS.filter((feed) => thisWeek.some((day) => storiesOn(day, feed.id) > 0)).map((feed) => feed.name),
  };
}

/**
 * Under "no usual yet": how much is counted, the day counting began and the first day a usual can exist. Where days
 * were missed since, that day has passed and only the weeks are given: nothing is filled in.
 */
export function noUsualWords(read: { weeksCounted: number; began: string | null; usualFrom: string | null }): string[] {
  const weeks = `${read.weeksCounted} of ${WEEKS_FOR_USUAL} weeks counted.`;
  if (read.began === null || read.usualFrom === null) return [weeks];
  return [weeks, `Counting began ${dayWords(read.began)}.`, `A usual needs ${WEEKS_FOR_USUAL} whole weeks before this one: ${longDayWords(read.usualFrom)} at the earliest.`];
}

/** "9 stories", "1 story", "No stories". */
export const storiesWords = (count: number) => (count === 0 ? 'No stories' : count === 1 ? '1 story' : `${count} stories`);

/** What follows the count: "usually 3", "as usual", "usually none", "usually 2 or 3", "no usual yet". */
export function usualWords(count: number, usual: number | null): string {
  if (usual === null) return 'no usual yet';
  const [low, high] = [Math.floor(usual), Math.ceil(usual)];
  if (count >= low && count <= high) return 'as usual';
  if (usual === 0) return 'usually none';
  return low === high ? `usually ${usual}` : `usually ${low} or ${high}`;
}

/** The figures the row mark is drawn from, or null where a row carries none: under 3 times the usual, under 5 stories, or no usual. */
export function newsMark(read: NewsRead): { count: number; usual: number; feeds: string[]; to: string } | null {
  if (read.state !== 'counted' || read.count === null || read.usual === null || read.usual <= 0) return null;
  if (read.count < MARK_STORIES || read.count < MARK_TIMES * read.usual) return null;
  return { count: read.count, usual: read.usual, feeds: read.feeds, to: read.to };
}

/** "Thu 24 Dec", from a UTC day. */
export const dayWords = (day: string) =>
  new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${day}T00:00:00Z`)).replace(',', '');

/** "24 Dec", for the foot of the chart. */
export const shortDayWords = (day: string) => new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${day}T00:00:00Z`));

/** The page's source line for the count: "News: CISA, week to Thu 24 Dec". With no story this week it names how many feeds were read. */
export function newsSource(read: NewsRead): string | null {
  if (read.state !== 'counted' || read.count === null) return null;
  return `News: ${read.feeds.length > 0 ? read.feeds.join(', ') : `${COUNTED_FEEDS.length} feeds`}, week to ${dayWords(read.to)}`;
}

export const NEWS_IS_A_COUNT = 'A count, not good or bad news';
export const feedName = (id: string) => COUNTED_FEEDS.find((feed) => feed.id === id)?.name ?? null;

/** One row's mark, as the kit's news tag takes it: the two figures and "CISA, Thu 24 Dec". */
export type RowNewsMark = { count: number; usual: number; from: string };

/**
 * The marks for a list's rows, and the names in it that are not counted. A name carries a mark only when its week is
 * well above its usual; a usual or quiet week has none, and a mark never moves a name up a list.
 */
export function rowNewsMarks(symbols: readonly string[], rows: readonly CompanyDay[], today: string): { marks: Record<string, RowNewsMark>; notCounted: string[] } {
  const marks: Record<string, RowNewsMark> = {};
  const notCounted: string[] = [];
  for (const symbol of new Set(symbols.map((each) => each.toUpperCase()))) {
    if (!isCounted(symbol)) {
      notCounted.push(symbol);
      continue;
    }
    const mark = newsMark(newsAgainstUsual(symbol, rows, today));
    if (mark) marks[symbol] = { count: mark.count, usual: mark.usual, from: `${mark.feeds.join(', ')}, ${dayWords(mark.to)}` };
  }
  return { marks, notCounted };
}

/** "News not counted for BHP.AX", for a list's source line: said, never shown as nought. Past two names it gives the number. */
export function notCountedWords(symbols: readonly string[]): string | null {
  if (symbols.length === 0) return null;
  return `News not counted for ${symbols.length <= 2 ? symbols.join(' or ') : `${symbols.length} names`}`;
}

/** "Thu 25 Mar 2027", from a UTC day: a day months off carries its year. */
export const longDayWords = (day: string) => `${dayWords(day)} ${day.slice(0, 4)}`;
