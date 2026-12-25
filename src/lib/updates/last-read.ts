/**
 * The read the Updates page draws, with the last good one behind it.
 *
 * The published read lives in the shared store (store.ts). When that store does not answer, the page
 * used to say "No read has been published yet", which is not true, and showed no figures. This keeps
 * the last read this server loaded, with the figures that go with it, in the server's own memory: it
 * is public data, it costs no extra read or write, and it cannot sit in the store that just failed.
 * A server that has loaded none yet asks the database for its copy of the last published read
 * (saved-read.ts, migration 147), and the page says it is the last saved one. With no copy either,
 * the page says the load failed.
 * A server that does hold one asks too, because the one it holds may be days old (it loaded Friday's,
 * the store went away, Monday's was published through another server): the newer of the two is
 * shown. It asks at most once a minute, so a database that is slow as well does not slow every draw.
 * While the store answers, the database is never asked.
 */
import { sessionView, type SessionView } from '@/lib/updates/session-view';
import { loadSavedRead } from '@/lib/updates/saved-read';
import { loadFacts, loadLatestRead, type PublishedRead } from '@/lib/updates/store';

interface Figures {
  view: SessionView;
  computedAt: string;
}

export interface LatestRead {
  /** Null when none is published, or when the load failed and none is kept. */
  read: PublishedRead | null;
  figures: Figures | null;
  /** Set when the store did not answer: when the read shown was last loaded, or null when none is kept. */
  failed?: { lastGoodAt: string | null; /** The read shown is the database's copy, not one this server loaded. */ saved?: true };
}

let kept: { read: PublishedRead; figures: Figures | null; at: string } | null = null;

/** How often a server that holds a read asks the database whether its copy is newer. */
export const COPY_ASK_EVERY_MS = 60_000;
let asked: { copy: PublishedRead | null; atMs: number } | null = null;

const writtenAt = (read: PublishedRead): number => Date.parse(read.updatedAt ?? read.publishedAt) || 0;

/** A later session, or the same session written again later. Sessions are YYYY-MM-DD, so they sort as text. */
export function isNewerRead(a: PublishedRead, b: PublishedRead): boolean {
  if (a.session !== b.session) return a.session > b.session;
  return writtenAt(a) > writtenAt(b);
}

/** Never combine a writer's words with numbers or a timestamp from a different read. */
async function figuresFor(read: PublishedRead): Promise<Figures | null> {
  try {
    const facts = await loadFacts(read.session);
    return facts && facts.hash === read.factsHash ? { view: sessionView(facts, 'worker'), computedAt: facts.computedAt } : null;
  } catch {
    return null;
  }
}

export async function latestReadForPage(now: Date = new Date(), saved: () => Promise<PublishedRead | null> = loadSavedRead): Promise<LatestRead> {
  let read: PublishedRead | null;
  try {
    read = await loadLatestRead();
  } catch {
    // The figures drawn from the session's facts live in the store that just failed: the copy shows its own published blocks.
    if (!kept) {
      const copy = await saved().catch(() => null);
      return copy ? { read: copy, figures: null, failed: { lastGoodAt: null, saved: true } } : { read: null, figures: null, failed: { lastGoodAt: null } };
    }
    if (!asked || now.getTime() - asked.atMs >= COPY_ASK_EVERY_MS) {
      // An ask that brings nothing may be the database failing too: the copy from the ask before stays.
      asked = { copy: (await saved().catch(() => null)) ?? asked?.copy ?? null, atMs: now.getTime() };
    }
    if (asked.copy && isNewerRead(asked.copy, kept.read)) return { read: asked.copy, figures: null, failed: { lastGoodAt: null, saved: true } };
    return { read: kept.read, figures: kept.figures, failed: { lastGoodAt: kept.at } };
  }
  if (!read) return { read: null, figures: null };
  const figures = await figuresFor(read);
  kept = { read, figures, at: now.toISOString() };
  asked = null;
  return { read, figures };
}

/** Test seam: a server that has loaded nothing yet. */
export function forgetLastReadForTests(): void {
  kept = null;
  asked = null;
}
