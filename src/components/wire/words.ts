/** What the wire says about each thing on it, in the shape explore-wire.html draws: a sentence, then whose and what it is. */
import type { FeedItem, FeedKind } from '@/lib/feed';
import { DEFAULT_DAY_ZONE, dayLabel, localDayIso } from '@/lib/local-day';
import { STATUS_WORD } from '@/lib/score-words';
import { validTimezone } from '@/lib/timezone';

/** The kind, as the end of a row's second line. A headline ends with its publisher instead. */
const KIND_WORD: Record<FeedKind, string> = { signal: 'Signal', news: 'News', event: 'Event' };

/** A status inside a sentence: "eased to no setup". */
const inSentence = (status: keyof typeof STATUS_WORD) => (status === 'no_signal' ? 'no setup' : STATUS_WORD[status]);

/**
 * A signal change: what happened, then the rest of it. "moved to Strong" only when the status before is known and
 * different; otherwise the score is what moved. An older row without its figures keeps the engine's own sentence.
 */
function signalSentence(item: FeedItem): { head: string; rest: string } {
  const { read, ticker } = item;
  if (!read) {
    const own = ticker && item.text.toUpperCase().startsWith(`${ticker.toUpperCase()} `) ? item.text.slice(ticker.length + 1) : item.text;
    return { head: ticker ? `${ticker} ${own}` : own.charAt(0).toUpperCase() + own.slice(1), rest: '' };
  }
  const up = read.score >= read.was;
  return read.wasStatus && read.wasStatus !== read.status
    ? { head: `${ticker} ${up ? 'moved' : 'eased'} to ${inSentence(read.status)}`, rest: `, score ${read.score}` }
    : { head: `${ticker} score ${up ? 'rose' : 'fell'} to ${read.score}`, rest: `, ${inSentence(read.status)}` };
}

/** A row's sentence: "NVDA moved to Strong, score 88", or the headline or event as it is. */
export function rowTitle(item: FeedItem): string {
  if (item.kind !== 'signal') return item.text;
  const { head, rest } = signalSentence(item);
  return head + rest;
}

/** The opened change's title: "NVDA moved to Strong". */
export const openedTitle = (item: FeedItem): string => signalSentence(item).head;

/** The line under a row: "RKLB · Rocket Lab · Space launch · Reuters". A signal's ticker is already in its sentence. */
export function rowLine(item: FeedItem, hasLink: boolean): string {
  return [
    item.kind === 'signal' ? undefined : item.ticker,
    item.who,
    item.kind === 'news' ? item.source : KIND_WORD[item.kind],
    item.kind === 'news' && !item.sample && !hasLink ? 'no link stored' : undefined,
    item.sample ? 'sample' : undefined,
  ].filter(Boolean).join(' · ');
}

/** What the change is measured against: "Was 73 the trading day before". */
export const wasWords = (was: number, basis: 'daily' | 'scan') => `Was ${was} ${basis === 'daily' ? 'the trading day before' : 'at the scan before'}`;

/** "9:05am" in a zone. */
export function clockIn(iso: string, zone?: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: validTimezone(zone) ?? DEFAULT_DAY_ZONE }).format(at).replace(/\s/g, '').toLowerCase();
}

/** "13 Dec" for a day. */
const dayMonth = (day: string) => dayLabel(day).replace(/^\w+ /, '');

/** The reader's day an item belongs to. An event's day is its own date, which no zone moves. */
export const dayOf = (item: FeedItem, zone?: string) => (item.kind === 'event' ? item.time.slice(0, 10) : localDayIso(new Date(item.time), zone));

const dayBefore = (day: string) => new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** "Today, 13 Dec", "Yesterday, 12 Dec", then "Thu 11 Dec"; and the same day inside a sentence. */
export function dayWords(day: string, todayIso: string): { heading: string; inline: string } {
  if (day === todayIso) return { heading: `Today, ${dayMonth(day)}`, inline: 'today' };
  if (day === dayBefore(todayIso)) return { heading: `Yesterday, ${dayMonth(day)}`, inline: 'yesterday' };
  return { heading: dayLabel(day), inline: dayLabel(day) };
}

/** Each day with its items, newest day first. A date with no time of its own follows what happened at a time. */
export function byDay(items: FeedItem[], zone?: string): { day: string; items: FeedItem[] }[] {
  const days = new Map<string, FeedItem[]>();
  for (const item of items) {
    const day = dayOf(item, zone);
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  return [...days]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([day, all]) => ({ day, items: [...all.filter((item) => item.kind !== 'event'), ...all.filter((item) => item.kind === 'event')] }));
}

/** "9:05am" for today, "9:05am, 12 Dec" for any other day. */
const momentIn = (iso: string, zone?: string, todayIso?: string) => {
  const day = localDayIso(new Date(iso), zone);
  return day === todayIso ? clockIn(iso, zone) : `${clockIn(iso, zone)}, ${dayMonth(day)}`;
};

/** The foot of the wire: "Scan 9:05am · Headlines: Finnhub, read 5:34pm, 12 Dec". Only what was really read is named. */
export function sourceWords(items: FeedItem[], newsReadAt: string | null | undefined, zone?: string, todayIso?: string): string | undefined {
  const live = items.filter((item) => !item.sample);
  const scan = live.filter((item) => item.kind === 'signal').map((item) => item.time).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  const news = live.some((item) => item.kind === 'news');
  const read = newsReadAt && Number.isFinite(Date.parse(newsReadAt)) ? `, read ${momentIn(newsReadAt, zone, todayIso)}` : '';
  return [scan ? `Scan ${momentIn(scan, zone, todayIso)}` : undefined, news ? `Headlines: Finnhub${read}` : undefined].filter(Boolean).join(' · ') || undefined;
}
