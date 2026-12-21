/**
 * The short reads for the friends circle and for connected accounts: the composer of the three Sydney
 * reads (daily-read.ts), with the world pulse first and what is new next. SERVER-ONLY.
 *
 * OFF unless SHORT_READS_ENABLED is exactly '1'. Until then nothing here runs, and both audiences get
 * the read they get today. The one exception is a rehearsal that asks for it: that goes to the owners
 * only, so they can see the short read in their own chat before it is switched on for anyone else.
 *
 * Switched on, it changes what a read says and nothing else. The same two reads a day go to the same
 * people at the same times, claimed the same way, with the same buttons under them. Whether a person
 * gets a read at all (mute, snooze, reads off, pause, quiet hours) is decided by the sender before it
 * asks here for a message, exactly as before.
 *
 * It only ever replaces a message. When a reader's short read cannot be made (the shared inputs could
 * not be read, the composer failed, the message is over its limit), the sender sends the older read.
 */
import { SYDNEY } from '@/lib/notifications/briefing-mode';
import type { LiveFiling } from '@/lib/sec/filings-live';
import type { SupabaseLike } from '@/lib/subscribe-store';
import type { WorldSnapshot } from '@/lib/world/compute';
import type { Headline } from '@/lib/world/news';
import { composeRead, READ_CHARS, visibleLength, type ComposedRead } from './daily-read';
import { companyInputs, marketInputs, scanInputs } from './read-sources';
import { sydneyReadGone } from './send-edition';
import type { ShortReadRecord } from './store';

export const shortReadsOn = (): boolean => process.env.SHORT_READS_ENABLED?.trim() === '1';

/** Said once, above the first short read of a person who has had the older one. */
export const NEW_LOOK = '<i>New look: shorter, with the world pulse first and the rest behind Full read.</i>';

/** The record of the copy with nobody's names in it: the group's, and what /read shows a chat with no read of its own. Never a chat id. */
export const EVERYONE = 'everyone';

/** How far back a read looks, so that it does not show a thing twice. */
const WEEK_MS = 7 * 86_400_000;

export type ShortKind = 'morning' | 'evening';

export interface ShortReader {
  holdings: string[];
  /** Names they watch and do not hold. */
  watched: string[];
  mutedSymbols?: string[];
  mutedThemes?: string[];
  /** What their reads of the past week showed. */
  previous: Set<string>;
  /** When their read before this one went out, or null when none is on record. */
  lastRead: number | null;
}

export interface ShortReads {
  /** The page that holds everything the message leaves out. */
  fullReadUrl: string;
  /** One reader's message, or null: the sender then sends the older read. */
  for(reader: ShortReader): ComposedRead | null;
}

/** What a sender is handed when the short reads are on. Absent, it sends today's read. */
export interface ShortReadsIo {
  /** Reads what every reader shares, once. `have` is what the sender has already read. Null when it cannot be read. */
  prepare(kind: ShortKind, ms: number, have: { snapshot: WorldSnapshot; headlines: Headline[] }): Promise<ShortReads | null>;
  /** The chat that already has today's Sydney read for this slot, or null (send-edition.ts). */
  gone(kind: ShortKind, date: string, ms: number): Promise<string | null>;
}

/** The Full read page, from any address on the app. Null when there is no address to build it from. */
export function fullReadPage(address: string | null | undefined): string | null {
  try {
    return address ? new URL('/updates/read', address).href : null;
  } catch {
    return null;
  }
}

export const sydneyDay = (ms: number): string => new Date(ms).toLocaleDateString('en-CA', { timeZone: SYDNEY });

/** The senders' handle on the short reads, or nothing while they are switched off. `preview` is an owners' rehearsal that asked to see them. */
export function shortReadsIo(deps: { client: SupabaseLike | null; app: string; filings: (ms: number) => Promise<LiveFiling[]> }, preview = false): ShortReadsIo | undefined {
  if (!shortReadsOn() && !preview) return undefined;
  const { client, app } = deps;
  return {
    async prepare(kind, ms, have) {
      try {
        // The board and the headlines are the ones the sender has already read: one firing, one view of the market.
        const sources = { client, headlines: async () => have.headlines, world: async () => have.snapshot, filings: deps.filings };
        const [market, scan, company] = await Promise.all([marketInputs(sources, ms), client ? scanInputs(client, ms) : { scans: [], prior: [] }, companyInputs(client, ms)]);
        const window = { slot: kind, date: sydneyDay(ms) };
        return {
          fullReadUrl: fullReadPage(app) ?? `${app}/updates/read`,
          for(reader) {
            try {
              const read = composeRead(
                window,
                ms,
                {
                  ...market,
                  ...scan,
                  ...company,
                  holdings: reader.holdings,
                  watched: reader.watched.map((symbol) => ({ symbol, target_price: null })),
                  mutedSymbols: reader.mutedSymbols ?? [],
                  mutedThemes: reader.mutedThemes ?? [],
                  previous: reader.previous,
                  lastRead: reader.lastRead,
                },
                app,
              );
              return read && visibleLength(read.html) <= READ_CHARS[kind] ? read : null;
            } catch {
              return null;
            }
          },
        };
      } catch {
        return null;
      }
    },
    gone: (kind, date, ms) => (client ? sydneyReadGone(client, kind, date, ms) : Promise.resolve(null)),
  };
}

/** The chat's earlier reads of the past week. A copy of `readId` itself (a retry, a forced re-send) is not an earlier read. */
const earlier = (record: ShortReadRecord | null, ms: number, readId: string) => (record?.shown ?? []).filter((past) => past.readId !== readId && past.at < ms && ms - past.at <= WEEK_MS);

/** What a chat's record says of its reads before this one. */
export function fromRecord(record: ShortReadRecord | null, ms: number, readId: string): Pick<ShortReader, 'previous' | 'lastRead'> {
  const past = earlier(record, ms, readId);
  return { previous: new Set(past.flatMap((read) => read.keys)), lastRead: past.length ? Math.max(...past.map((read) => read.at)) : null };
}

/** The record after this read has reached the chat. */
export function nextRecord(record: ShortReadRecord | null, read: ComposedRead, ms: number, readId: string): ShortReadRecord {
  return { html: read.html, shown: [...earlier(record, ms, readId), { at: ms, readId, keys: read.keys }].slice(-20) };
}

type LinkButton = { text: string; url: string };

/** The read's own buttons, with the page behind the message added to the last row. */
export function withFullRead<B extends { text: string }>(keyboard: { inline_keyboard: B[][] }, url: string): { inline_keyboard: Array<Array<B | LinkButton>> } {
  const rows = keyboard.inline_keyboard;
  const full: LinkButton = { text: 'Full read', url };
  return { inline_keyboard: rows.length ? [...rows.slice(0, -1), [...rows[rows.length - 1]!, full]] : [[full]] };
}
