/**
 * What the Updates page shows for a published read - the wording decisions, kept out of the
 * component so they can be tested.
 */
import type { PublishedRead } from '@/lib/updates/store';
import { isTradingDayOn } from '@/lib/market-calendar';

const DAY = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** "Thursday 5 November 2026" for a session's New York day. */
export function sessionLabel(session: string): string {
  const date = new Date(`${session}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? session : DAY.format(date).replace(',', '');
}

/**
 * Who wrote the prose, in words a reader can weigh: the model's own name, and whether it ran on a
 * free hosted tier or on Lyra's own machine. Never a brand claim the app cannot stand behind.
 */
export function writerLabel(read: PublishedRead): string | null {
  if (!read.prose || !read.writer) return null;
  return `${writtenBy(read.writer.model, read.writer.provider)}. Every figure in it was checked against the engine's own before it was published.`;
}

const HOSTED = new Set(['groq', 'cloudflare', 'openrouter']);
/** A file on whichever machine ran the model, which means nothing to a reader and is not theirs to see. */
const FILE_PATH = /^[/~.]|\\|\.gguf$/i;

/** "Written by ..." in a reader's words: never a server path, and plain "Lyra" when the writer is unknown. */
export function writtenBy(model: string, provider: string): string {
  const named = model.trim() && !FILE_PATH.test(model.trim()) ? modelName(model.trim()) : null;
  if (provider === 'local') return named ? `Written by ${named}, ${modelHost(provider)}` : "Written by an open model running on Lyra's own machine";
  return named && HOSTED.has(provider) ? `Written by ${named}, ${modelHost(provider)}` : 'Written by Lyra';
}

/** A model's own name without its host's prefix: "@cf/google/gemma-4-26b-a4b-it" -> "gemma-4-26b-a4b-it". */
export function modelName(model: string): string {
  return model.replace(/^@cf\/[^/]+\//, '').replace(/^[^/]+\//, '');
}

/** Where an open model ran, in a reader's words. */
export function modelHost(provider: string): string {
  return provider === 'local' ? "an open-source model running on Lyra's own machine" : 'an open-source model on a free hosted tier';
}

/** The read's paragraphs, in order. */
export function paragraphs(prose: string | null): string[] {
  return (prose ?? '')
    .split(/\n\s*\n/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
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
