/** What the wire says about each thing on it, in the shape explore-wire.html draws: a sentence, then whose and what it is. */
import { MARKET_DAY_ZONE } from '@/lib/calendar';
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

/** True of a daily score: it moved at a close, and the row's own time is only when Lyra last read prices. */
const isDaily = (item: FeedItem) => item.kind === 'signal' && item.read?.basis === 'daily';

/** The close a daily score was read from: "Fri 18 Dec close". Undefined for a scan's score, or a day the read does not know. */
export const closeWords = (item: FeedItem): string | undefined => (isDaily(item) && item.read?.day ? `${dayLabel(item.read.day)} close` : undefined);

/**
 * The day an item belongs to: the reader's day for something that happened at a time, an event's own date, and for a
 * daily score the exchange's day it closed on, however long ago that was and whenever prices were last read.
 */
export function dayOf(item: FeedItem, zone?: string): string {
  if (item.kind === 'event') return item.time.slice(0, 10);
  return (isDaily(item) && item.read?.day) || localDayIso(new Date(item.time), zone);
}

/** When, at the end of a row: a time of day, "close" for a daily score, and an event's own time where one is published. */
export function whenWords(item: FeedItem, zone?: string): string | undefined {
  if (item.kind === 'event') return item.clock?.split(' ')[0];
  if (isDaily(item)) return item.read?.day ? 'close' : undefined;
  return clockIn(item.time, zone);
}

/** Did this headline come out on the day of the change? A close belongs to its exchange's day, so the headline is dated there too. */
export function sameDayAs(signal: FeedItem, headline: FeedItem, zone?: string): boolean {
  const market = /\.AX$/i.test(signal.ticker ?? '') ? MARKET_DAY_ZONE.au : MARKET_DAY_ZONE.us;
  return dayOf(headline, closeWords(signal) ? market : zone) === dayOf(signal, zone);
}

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

/**
 * Where the signal rows came from: "Scores at the Fri 18 Dec close, Yahoo Finance prices read 1:41pm" for daily scores, "Scan 9:05am"
 * for a stored scan's. Exchanges close on different days, so each close among the rows is named.
 */
function scoresWords(signals: FeedItem[], zone?: string, todayIso?: string): string[] {
  const newest = (rows: FeedItem[]) => rows.map((item) => item.time).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  const daily = signals.filter(isDaily);
  const closes = [...new Set(daily.flatMap((item) => item.read?.day ?? []))].sort().map(dayLabel);
  const pricesRead = newest(daily);
  const scan = newest(signals.filter((item) => !isDaily(item)));
  return [
    ...(pricesRead ? [`${closes.length ? `Scores at the ${closes.join(' and ')} ${closes.length > 1 ? 'closes' : 'close'}, Yahoo Finance prices` : 'Yahoo Finance prices'} read ${momentIn(pricesRead, zone, todayIso)}`] : []),
    ...(scan ? [`Scan ${momentIn(scan, zone, todayIso)}`] : []),
  ];
}

/** The foot of the wire: the scores, then "Headlines: Finnhub, read 5:34pm, 12 Dec". Only what was really read is named. */
export function sourceWords(items: FeedItem[], newsReadAt: string | null | undefined, zone?: string, todayIso?: string): string | undefined {
  const live = items.filter((item) => !item.sample);
  const news = live.some((item) => item.kind === 'news');
  const read = newsReadAt && Number.isFinite(Date.parse(newsReadAt)) ? `, read ${momentIn(newsReadAt, zone, todayIso)}` : '';
  return [...scoresWords(live.filter((item) => item.kind === 'signal'), zone, todayIso), ...(news ? [`Headlines: Finnhub${read}`] : [])].join(' · ') || undefined;
}
