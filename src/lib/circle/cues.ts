/**
 * "Take a look" cues: what happened, which of your names it touches, where to look. Code picks the
 * event and writes every line from a stored, dated briefing item with its source; nothing here is
 * written by a model for the reader, and no line says what to do with money.
 */
import type { Briefing } from '@/lib/briefing';
import { ADVICE } from '@/lib/messaging/exam';
import { RESEARCH_SUFFIX } from '@/lib/notifications/templates';
import { escapeHtml } from '@/lib/notifications/telegram-templates';
import { tickerWords } from '@/lib/ticker-words';
import { floorFor } from '@/lib/preferences/floor';
import type { CircleMember } from './store';

export interface CueEvent {
  symbol: string;
  headline: string;
  /** The date of the briefing that carried it, YYYY-MM-DD. Not the day of the news, which the briefing does not store. */
  date: string;
  url: string;
  /** What the briefing calls the source ("Reuters", "company release"); the address's own name stands in without it. */
  source?: string;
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
    const from = item.sources.find((source) => /^https:\/\/\S+$/.test(source.url));
    const url = from?.url;
    const source = from?.label?.replace(/\s+/g, ' ').trim().slice(0, 60);
    const headline = item.headline.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!url || !headline || ADVICE.test(headline)) return [];
    return [...new Set([item.ticker, ...item.lyraSymbols].filter(Boolean))].map((symbol) => ({ symbol, headline, date: briefing.date, url, ...(source ? { source } : {}) }));
  });
}

/** Off until the owner switches it on: before then no cue is sent or recorded. */
export const cuesOn = (): boolean => process.env.CUES_ENABLED?.trim() === '1';

/** Who published it, as a reader would say it: the address's own name, with no "www". */
function sourceName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}

/** "<b>Texas Instruments</b> (TXN) · chips": the company by its name, then its code and what it does when Lyra knows. */
function nameLine(symbol: string): string {
  const words = tickerWords(symbol);
  const named = words.name ? `<b>${escapeHtml(words.name)}</b> (${escapeHtml(symbol)})` : `<b>${escapeHtml(symbol)}</b>`;
  return `${named}${words.what ? ` · ${escapeHtml(words.what)}` : ''}`;
}

/**
 * Where the news was published: the source's name is the link to it. No day beside it. The only day held is
 * the briefing's, and a briefing can carry news from days before (a catch-up item), so it would misdate it.
 */
const sourced = (event: CueEvent): string => `<a href="${escapeHtml(event.url)}">${escapeHtml(event.source || sourceName(event.url))}</a>`;

export interface CuePlan {
  /** Telegram HTML, in the shape of the 21 Dec mock's "News on a name you hold". */
  text: string;
  sent: CueSent[];
  keyboard: { inline_keyboard: Array<Array<{ text: string; url: string } | { text: string; callback_data: string }>> };
}

/** Today's one cue message for a member, or null: switched off, below the floor, nothing new, or sent already. */
export function planCues(member: CircleMember, events: readonly CueEvent[], today: string, appUrl: string): CuePlan | null {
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

  // What happened is the stored headline, word for word: code does not rewrite what an outlet wrote.
  const told = (event: CueEvent): string[] => {
    const earlier = kept.filter((cue) => cue.symbol === event.symbol).map((cue) => cue.date).sort().at(-1);
    return [...(earlier ? [`More on your ${escapeHtml(event.symbol)} note of ${dayLabel(earlier)}.`] : []), escapeHtml(event.headline)];
  };
  const one = picked.length === 1;
  const text = one
    ? ['<b>News on a name you hold</b>', nameLine(picked[0]!.symbol), '', ...told(picked[0]!), `<i>${sourced(picked[0]!)} · ${RESEARCH_SUFFIX}</i>`].join('\n')
    : ['<b>News on names you hold</b>', ...picked.map((event) => ['', nameLine(event.symbol), ...told(event), `<i>${sourced(event)}</i>`].join('\n')), '', `<i>${RESEARCH_SUFFIX}</i>`].join('\n');

  // "Open TXN" goes to the name's page. A page needs a real address to open, so a local one gets no button.
  const base = appUrl.replace(/\/$/, '');
  const open = base.startsWith('https://') ? picked.map((event) => ({ text: `Open ${event.symbol}`, url: `${base}/tickers/${encodeURIComponent(event.symbol)}` })) : [];
  const fewer = { text: 'Fewer of these', callback_data: 'cl:fw' };
  return {
    text,
    sent: [...kept, ...picked.map((event) => ({ symbol: event.symbol, url: event.url, date: today }))],
    keyboard: { inline_keyboard: one ? [[...open, fewer]] : [...(open.length ? [open] : []), [fewer]] },
  };
}
