/**
 * What the Updates page shows for a published read - the wording decisions, kept out of the
 * component so they can be tested.
 */
import { moveWording } from '@/lib/ai/guardrails/move-wording';
import type { PublishedRead } from '@/lib/updates/store';
import { isTradingDayOn } from '@/lib/market-calendar';

const DAY = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** "Thursday 5 November 2026" for a session's New York day. */
export function sessionLabel(session: string): string {
  const date = new Date(`${session}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? session : DAY.format(date).replace(',', '');
}

/** Who wrote the prose, in words a reader can weigh. Never a brand claim the app cannot stand behind. */
export function writerLabel(read: PublishedRead): string | null {
  if (!read.prose || !read.writer) return null;
  return `${writtenBy(read.writer.provider)}. Every figure in it was checked against the engine's own before it was published.`;
}

const HOSTED = new Set(['groq', 'cloudflare', 'openrouter']);

/**
 * "Written by ..." in a reader's words, from where the model ran: Ask's own "free open-source model", or one
 * on Lyra's own machine. The model's id ("gpt-oss-120b") and the file it was loaded from mean nothing to a
 * reader, so neither is said. Plain "Lyra" when the writer is unknown.
 */
export function writtenBy(provider: string): string {
  if (provider === 'local') return "Written by an open-source model running on Lyra's own machine";
  return HOSTED.has(provider) ? 'Written by a free open-source model' : 'Written by Lyra';
}

/** The read's paragraphs, in order. A read stored before its moves were put right is put right here. */
export function paragraphs(prose: string | null): string[] {
  return (prose ?? '')
    .split(/\n\s*\n/)
    .map((part) => moveWording(part.replace(/\s+/g, ' ').trim()))
    .filter(Boolean);
}

/** The New York day of the latest US session that has closed by `now` (trading days by the NYSE calendar, 4pm; an early close is still that day). */
export function latestClosedSession(now: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((part) => [part.type, part.value]),
  );
  const day = new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`);
  if (Number(parts.hour) < 16) day.setUTCDate(day.getUTCDate() - 1);
  while (!isTradingDayOn(day.toISOString().slice(0, 10), 'US')) day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

/** True when a newer US session has closed than the one the read is about, so the page can say its read is not the latest. */
export function readMayBeStale(session: string, now: Date): boolean {
  return latestClosedSession(now) > session;
}

export const STALE_READ_NOTE = 'A newer US session may have closed since this one. Its read is written after the close and appears here once it has been checked.';

/** Solo works its read out again from Yahoo's closes: a short retry while a session's closes are still coming in. */
export const SOLO_STALE_READ_NOTE = 'Lyra asks again in a few minutes.';
