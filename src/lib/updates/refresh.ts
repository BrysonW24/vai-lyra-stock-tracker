/**
 * One recompute of the newest session's figures after its close, because the price source revises the last
 * day's volume: a read written an hour or two after the close can score a name differently from every page
 * read the next morning (GTLB 75 against 80, 18 Dec).
 *
 * The next scheduled writer run at least `SETTLE_MS` after the close gets the recomputed facts, when their
 * hash differs, and writes the read again. Publishing only stores it: nothing is sent to anyone. It happens
 * once a session. The recomputed facts wait beside the served ones until the read written from them is
 * published, so the page never pairs one read's words with another's figures.
 */
import { closeOn } from '@/lib/market-story/load';
import { computeSessionFacts, type SessionFacts } from '@/lib/updates/facts';
import { loadFinalFacts, loadRead, loadRefreshed, markRefreshed, saveFinalFacts, tryLock } from '@/lib/updates/store';

export const SETTLE_MS = 11 * 3_600_000;

/** The facts the newest session's read should be rewritten from, or null when there is nothing to redo. */
export async function refreshedFacts(served: SessionFacts, now: number = Date.now()): Promise<SessionFacts | null> {
  const session = served.session;
  const read = await loadRead(session);
  if (!read || (await loadRefreshed(session))) return null;
  const waiting = await loadFinalFacts(session);
  // Already rewritten from them, and only the done mark was lost: set it, never write the read a second time.
  if (waiting && read.factsHash === waiting.hash) {
    await markRefreshed(session);
    return null;
  }
  if (waiting) return waiting;
  // The calendar's close: a row's candle_time is the session's open.
  if (!(now >= closeOn(session).getTime() + SETTLE_MS) || !(await tryLock(`final:${session}`, 90))) return null;
  const computed = await computeSessionFacts();
  // A thinner or different session is a poor read of the source, not a revision: a later run tries again.
  if (!computed.ok || computed.facts.session !== session || computed.facts.rows.length < served.rows.length) return null;
  if (computed.facts.hash === served.hash) {
    await markRefreshed(session);
    return null;
  }
  await saveFinalFacts(computed.facts);
  return computed.facts;
}
