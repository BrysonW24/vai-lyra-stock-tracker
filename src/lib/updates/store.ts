/**
 * Where Lyra's free updates are kept: the session facts the writer was given, and the reads that
 * were published from them.
 *
 * Lyra's database is parked (the free product has no accounts), so this lives in the Redis that is
 * already attached. That makes it the one place in the app where the cache is NOT optional -
 * everywhere else `src/lib/cache.ts` degrades to memory and nobody notices. Here a memory fallback
 * would be a lie: a read "published" into one serverless instance's memory is published to nobody.
 * So with no shared store configured every function below throws StoreUnavailableError, and the
 * routes say plainly that updates are not switched on.
 *
 * Keys (all under `lyra:updates:`, or `lyra:demo:updates:` on a copy with no database):
 *   facts:<session>        the rows served for a session, with their hash        kept 14 days
 *   read:<session>         the published market read for a session                kept 400 days
 *   latest-read            the session of the newest published read
 *   facts-final:<session>  recomputed facts waiting for their read (refresh.ts)  kept 14 days
 *   refreshed:<session>    set once the session's one recompute is done          kept 14 days
 *   rehearsal:<session>    what a rehearsal run would have published              kept 2 days
 * A session is its New York day, YYYY-MM-DD.
 */
import { sharedStoreConfigured, storePrefix, upstashCommand } from '@/lib/cache';
import type { SessionFacts } from '@/lib/updates/facts';

export class StoreUnavailableError extends Error {
  constructor() {
    super('updates store: no shared store is configured');
    this.name = 'StoreUnavailableError';
  }
}

/** Per site: a read published to one is not shown by the other. */
const prefix = () => `${storePrefix()}updates:`;
const DAY = 86_400;
const FACTS_TTL = 14 * DAY;
const READ_TTL = 400 * DAY;
const REHEARSAL_TTL = 2 * DAY;

export const SESSION_RE = /^\d{4}-\d{2}-\d{2}$/;

/** One titled block of the figures under a read - composed by code from the facts, never by a model. */
export interface FigureBlock {
  title: string;
  lines: string[];
}

export interface ReadWriter {
  /** `groq`, `cloudflare`, `openrouter` or `local` (Lyra's own machine). */
  provider: string;
  model: string;
}

export interface PublishedRead {
  kind: 'market_read';
  session: string;
  /** The hash of the facts it was written from - the facts the app itself served. */
  factsHash: string;
  publishedAt: string;
  /** Set when the read was written again from the final volume; `publishedAt` stays the first time. */
  updatedAt?: string;
  figures: FigureBlock[];
  /** The model-written read: paragraphs separated by blank lines. Null means figures only. */
  prose: string | null;
  /** When there is no prose, why - in words a reader can be shown. */
  proseNote: string | null;
  writer: ReadWriter | null;
}

async function command(cmd: (string | number)[]): Promise<unknown | null> {
  if (!sharedStoreConfigured()) throw new StoreUnavailableError();
  return upstashCommand(cmd);
}

async function getJson<T>(key: string): Promise<T | null> {
  const raw = await command(['GET', prefix() + key]);
  if (typeof raw !== 'string' || raw === '') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  await command(['SET', prefix() + key, JSON.stringify(value), 'EX', ttlSeconds]);
}

/** Whether updates can be stored and read on this deployment at all. */
export function updatesAvailable(): boolean {
  return sharedStoreConfigured();
}

export const loadFacts = (session: string) => getJson<SessionFacts>(`facts:${session}`);
export const saveFacts = (facts: SessionFacts) => setJson(`facts:${facts.session}`, facts, FACTS_TTL);

export const loadFinalFacts = (session: string) => getJson<SessionFacts>(`facts-final:${session}`);
export const saveFinalFacts = (facts: SessionFacts) => setJson(`facts-final:${facts.session}`, facts, FACTS_TTL);
export const loadRefreshed = (session: string) => getJson<boolean>(`refreshed:${session}`);
export const markRefreshed = (session: string) => setJson(`refreshed:${session}`, true, FACTS_TTL);

export const loadRead = (session: string) => getJson<PublishedRead>(`read:${session}`);

/** Publish a read: store it, and point "latest" at it unless a newer session is already there. */
export async function saveRead(read: PublishedRead): Promise<void> {
  await setJson(`read:${read.session}`, read, READ_TTL);
  const latest = await command(['GET', `${prefix()}latest-read`]);
  if (typeof latest !== 'string' || latest < read.session) await command(['SET', `${prefix()}latest-read`, read.session]);
}

export const saveRehearsal = (read: PublishedRead) => setJson(`rehearsal:${read.session}`, read, REHEARSAL_TTL);

/**
 * Take a short lock, so one caller does a piece of work and the rest wait for its result instead of
 * repeating it (computing a session's facts means a request to the price source for every name).
 * True when this caller holds it. It expires by itself: nothing needs to release it.
 */
export async function tryLock(name: string, ttlSeconds: number): Promise<boolean> {
  return (await command(['SET', `${prefix()}lock:${name}`, '1', 'NX', 'EX', ttlSeconds])) === 'OK';
}

export async function loadLatestRead(): Promise<PublishedRead | null> {
  const session = await command(['GET', `${prefix()}latest-read`]);
  return typeof session === 'string' && SESSION_RE.test(session) ? loadRead(session) : null;
}

// --- The evening briefing ------------------------------------------------------------------------
//
//   briefing:<date>            the published briefing for a reader-local date       kept 400 days
//   briefing-dates             the dates that have one, newest first (JSON array)
//   latest-briefing            the date of the newest published briefing
//   rehearsal:briefing:<date>  what a rehearsal run would have published            kept 2 days
//
// The payload is stored in the shape `briefingFromRow` (src/lib/briefing.ts) already reads - the
// shape the paid briefing's database rows carry - so the /briefing page shows both the same way.

const BRIEFING_TTL = 400 * DAY;
const BRIEFING_INDEX_MAX = 90;

export interface StoredBriefing {
  kind: 'briefing';
  /** The reader-local date the briefing is for (YYYY-MM-DD). */
  date: string;
  publishedAt: string;
  /** The row payload: date, items (snake_case, as the worker writes them), desk_notes, model, fun_fact ... */
  payload: Record<string, unknown>;
}

export const loadBriefing = (date: string) => getJson<StoredBriefing>(`briefing:${date}`);

/** The dates that have a published briefing, newest first. */
export async function listBriefingDates(): Promise<string[]> {
  const dates = await getJson<unknown>('briefing-dates');
  return Array.isArray(dates) ? dates.filter((date): date is string => typeof date === 'string' && SESSION_RE.test(date)) : [];
}

/** Publish a briefing: store it, index its date, and point "latest" at it unless a newer one is there. */
export async function saveBriefing(briefing: StoredBriefing): Promise<void> {
  await setJson(`briefing:${briefing.date}`, briefing, BRIEFING_TTL);
  const dates = await listBriefingDates();
  const index = [briefing.date, ...dates.filter((date) => date !== briefing.date)].sort((a, b) => (a < b ? 1 : -1)).slice(0, BRIEFING_INDEX_MAX);
  await command(['SET', `${prefix()}briefing-dates`, JSON.stringify(index)]);
  const latest = await command(['GET', `${prefix()}latest-briefing`]);
  if (typeof latest !== 'string' || latest < briefing.date) await command(['SET', `${prefix()}latest-briefing`, briefing.date]);
}

export const saveBriefingRehearsal = (briefing: StoredBriefing) => setJson(`rehearsal:briefing:${briefing.date}`, briefing, REHEARSAL_TTL);

/** The newest `limit` published briefings, newest first. */
export async function loadRecentBriefings(limit = 7): Promise<StoredBriefing[]> {
  const dates = (await listBriefingDates()).slice(0, limit);
  const loaded = await Promise.all(dates.map((date) => loadBriefing(date)));
  return loaded.filter((briefing): briefing is StoredBriefing => briefing !== null);
}
