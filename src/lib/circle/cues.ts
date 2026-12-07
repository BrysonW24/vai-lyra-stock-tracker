/**
 * "Take a look" cues: what happened, which of your names it touches, where to look. Code picks the
 * event and writes every line from a stored, dated briefing item with its source; nothing here is
 * written by a model for the reader, and no line says what to do with money.
 */
import type { Briefing } from '@/lib/briefing';
import { ADVICE } from '@/lib/messaging/exam';
import { floorFor } from '@/lib/preferences/floor';
import type { CircleMember } from './store';

export interface CueEvent {
  symbol: string;
  headline: string;
  /** The date of the briefing that carried it, YYYY-MM-DD. */
  date: string;
  url: string;
}

export interface CueSent {
  symbol: string;
  /** The source the cue was about: the same event is never sent twice. */
  url: string;
  date: string;
}

export const CUE_NAMES = 3;
export const CUE_KEPT_DAYS = 14;
const EVENT_FRESH_DAYS = 2;
const DAY_MS = 86_400_000;

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
const dayLabel = (date: string) => new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)).replace(',', '');

/** The briefing's items as events, one per name each: only those with a web source and no advice wording. */
export function eventsFromBriefing(briefing: Pick<Briefing, 'date' | 'items'> | undefined): CueEvent[] {
  if (!briefing) return [];
  return briefing.items.flatMap((item) => {
    const url = item.sources.find((source) => /^https:\/\/\S+$/.test(source.url))?.url;
    const headline = item.headline.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!url || !headline || ADVICE.test(headline)) return [];
    return [...new Set([item.ticker, ...item.lyraSymbols].filter(Boolean))].map((symbol) => ({ symbol, headline, date: briefing.date, url }));
  });
}

/** Off until the owner switches it on: before then no cue is sent or recorded. */
export const cuesOn = (): boolean => process.env.CUES_ENABLED?.trim() === '1';

/** Today's one cue message for a member, or null: switched off, below the floor, nothing new, or sent already. */
export function planCues(member: CircleMember, events: readonly CueEvent[], today: string, appUrl: string): { text: string; sent: CueSent[] } | null {
  if (!cuesOn()) return null;
  const nowMs = Date.parse(`${today}T00:00:00Z`);
  const checkIn = member.checkIn;
  const answers = checkIn?.ticks.includes('look') ? { cues: { value: 'yes', at: checkIn.at } } : {};
  const names = member.holdings.filter((symbol) => !(member.muted ?? []).includes(symbol));
  if (!floorFor(2, { profile: { capTiers: member.capTiers ?? [], subjects: member.topics, holdings: names, answers } }, nowMs).met) return null;

  const kept = (member.cuesSent ?? []).filter((cue) => daysBetween(cue.date, today) < CUE_KEPT_DAYS);
  const gap = member.fewerCues ? 7 : 1;
  if (kept.some((cue) => daysBetween(cue.date, today) < gap)) return null;

  const picked: CueEvent[] = [];
  for (const symbol of names) {
    const event = events.find(
      (one) => one.symbol === symbol && daysBetween(one.date, today) <= EVENT_FRESH_DAYS && !kept.some((cue) => cue.url === one.url) && !picked.some((other) => other.url === one.url),
    );
    if (event) picked.push(event);
    if (picked.length === CUE_NAMES) break;
  }
  if (!picked.length) return null;

  const base = appUrl.replace(/\/$/, '');
  const blocks = picked.map((event) => {
    const earlier = kept.filter((cue) => cue.symbol === event.symbol).map((cue) => cue.date).sort().at(-1);
    return [
      `${event.symbol} - you hold it`,
      ...(earlier ? [`More on your ${event.symbol} note of ${dayLabel(earlier)}.`] : []),
      `What happened: ${event.headline} (${dayLabel(event.date)}). Source: ${event.url}`,
      `Worth a look: the source, and ${event.symbol} in Lyra: ${base}/tickers/${encodeURIComponent(event.symbol)}`,
    ].join('\n');
  });
  return {
    text: [...blocks, 'Research, not advice.'].join('\n\n'),
    sent: [...kept, ...picked.map((event) => ({ symbol: event.symbol, url: event.url, date: today }))],
  };
}

export const FEWER_CUES_KEYBOARD = { inline_keyboard: [[{ text: 'Fewer of these', callback_data: 'cl:fw' }]] };
