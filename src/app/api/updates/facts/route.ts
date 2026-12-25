import { NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { rateLimitShared } from '@/lib/ratelimit';
import { computeSessionFacts, currentSession } from '@/lib/updates/facts';
import type { SessionFacts } from '@/lib/updates/facts';
import { refreshedFacts } from '@/lib/updates/refresh';
import { loadFactsCopy, loadSavedReadFor, saveFactsCopy, savedFacts } from '@/lib/updates/saved-facts';
import { SESSION_RE, StoreUnavailableError, loadFacts, loadRead, saveFacts, saveRead, tryLock, updatesAvailable } from '@/lib/updates/store';

export const dynamic = 'force-dynamic';
/** Computing a session's facts asks the price source about every listed name. */
export const maxDuration = 60;

/**
 * The facts for the newest completed US session, in the shape the writer's `build_facts` reads
 * (src/lib/updates/facts.ts). Public market data, computed once per session and kept: the first
 * caller after a close pays for the fan-out, everyone after reads the stored rows - which is also
 * what makes the facts STABLE. A published read quotes their hash, and the app only accepts a read
 * written from the facts it served.
 *
 * `published` tells the writer whether this session already has its read. `refresh` asks it to write that
 * read again, once, from the rows sent with it: the final day's volume was revised (src/lib/updates/refresh.ts).
 *
 * `?session=YYYY-MM-DD` asks for an EARLIER session the app already served, so a writer that missed
 * one (a failed run, a held deployment) can catch it up. It answers from the stored facts only and
 * never computes: a past session's facts are the ones a read may quote, or none at all
 * (404 `not_served`). Stored facts are kept 14 days.
 *
 * WITH THE SHARED STORE AWAY the same answers come from the database's copy of the facts
 * (src/lib/updates/saved-facts.ts): a session computed there is saved there once, first one wins, so the
 * facts are as stable as in the store. What was worked out is held on the server for five minutes and used
 * again until the database serves that session. No rewrite from the final volume is offered meanwhile. When the
 * store answers again and holds less than the database (facts or a read published while it was away),
 * what the database holds is put back into it, so the two never serve different facts for one session.
 */
export async function GET(request: NextRequest) {
  if (!updatesAvailable()) return NextResponse.json({ ok: false, reason: 'not_configured' }, { status: 503 });
  const limited = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'updates_facts', capacity: 20, windowMs: 60_000 });
  if (!limited.allowed) {
    return NextResponse.json({ ok: false, reason: 'rate_limited' }, { status: 429, headers: { 'Retry-After': String(limited.retryAfterSec) } });
  }

  const asked = request.nextUrl.searchParams.get('session');
  if (asked !== null) {
    if (!SESSION_RE.test(asked)) return NextResponse.json({ ok: false, reason: 'bad_session' }, { status: 400 });
    try {
      const stored = (await loadFacts(asked)) ?? (await savedFacts(asked));
      if (!stored) return NextResponse.json({ ok: false, reason: 'not_served' }, { status: 404 });
      const published = (await loadRead(asked)) !== null || (await loadSavedReadFor(asked)) !== null;
      return NextResponse.json({ ok: true, published, ...stored });
    } catch (error) {
      if (error instanceof StoreUnavailableError) return NextResponse.json({ ok: false, reason: 'not_configured' }, { status: 503 });
      // The store is there and did not answer: the database's copy, or nothing.
      const copy = await savedFacts(asked);
      if (!copy) return NextResponse.json({ ok: false, reason: 'error' }, { status: 500 });
      return NextResponse.json({ ok: true, published: (await loadSavedReadFor(asked)) !== null, ...copy });
    }
  }

  let session: string | null = null;
  try {
    session = await currentSession();
    if (!session) return NextResponse.json({ ok: false, reason: 'no_prices' }, { status: 503 });

    let facts = await loadFacts(session);
    if (!facts) {
      // Facts served while the store was away are the session's facts: put them back, never compute others.
      facts = await savedFacts(session);
      if (facts) await saveFacts(facts);
    }
    if (!facts) {
      // One caller computes; anyone arriving meanwhile is told to come back rather than start a
      // second fan-out against the price source.
      if (!(await tryLock(`facts:${session}`, 90))) {
        return NextResponse.json({ ok: false, reason: 'computing' }, { status: 202, headers: { 'Retry-After': '20' } });
      }
      const computed = await computeSessionFacts();
      if (!computed.ok) {
        return NextResponse.json({ ok: false, reason: computed.reason, covered: computed.covered, listed: computed.listed }, { status: 503 });
      }
      // Stored under the session the names agreed on, never overwriting facts already served for
      // it: a read may be on its way that quotes their hash.
      facts = (await loadFacts(computed.facts.session)) ?? computed.facts;
      if (facts === computed.facts) {
        await saveFacts(facts);
        // The database's copy, for a publish on a day the store does not answer. It never fails this request.
        await saveFactsCopy(facts);
      }
    }
    let published = (await loadRead(facts.session)) !== null;
    if (!published) {
      // A read published while the store was away is only in the database: put it back with its facts.
      const copy = await loadSavedReadFor(facts.session);
      const quoted = copy && copy.factsHash !== facts.hash ? await savedFacts(facts.session) : facts;
      if (copy && quoted && quoted.hash === copy.factsHash) {
        if (quoted !== facts) await saveFacts(quoted);
        await saveRead(copy);
        facts = quoted;
        published = true;
      }
    }
    // A recompute that fails leaves the facts as served.
    const final = published ? await refreshedFacts(facts).catch(() => null) : null;
    return NextResponse.json({ ok: true, published, ...(final ?? facts), ...(final ? { refresh: true } : {}) });
  } catch (error) {
    if (error instanceof StoreUnavailableError) return NextResponse.json({ ok: false, reason: 'not_configured' }, { status: 503 });
    const away = session ? await withStoreAway(session).catch(() => null) : null;
    return away ?? NextResponse.json({ ok: false, reason: 'error' }, { status: 500 });
  }
}

/** How long what was worked out with the store away is used again, while the database holds nothing for the session asked for. */
const HOLD_MS = 5 * 60_000;
/** A computation made with the store away. `until` is null while it runs: one at a time on this server, as there is no shared lock to take. */
interface Worked {
  session: string;
  result: ReturnType<typeof computeSessionFacts>;
  until: number | null;
}
let worked: Worked | null = null;

/**
 * A session's facts worked out with the store away: the running computation, the one just made, or a new one.
 * Whatever came of it is held for HOLD_MS, so the next caller tries to save the same facts, with no new price reads.
 */
function workedOut(session: string): ReturnType<typeof computeSessionFacts> {
  if (worked && (worked.until === null || (worked.session === session && Date.now() < worked.until))) return worked.result;
  const run: Worked = { session, result: computeSessionFacts(), until: null };
  const hold = () => {
    run.until = Date.now() + HOLD_MS;
  };
  run.result.then(hold, hold);
  worked = run;
  return run.result;
}

/**
 * The newest session's facts with the shared store away, from the database. Null when the database
 * cannot vouch for them either, and the caller answers as it did before there was a copy.
 */
async function withStoreAway(session: string): Promise<NextResponse | null> {
  let facts: SessionFacts | null | 'unreadable' = await loadFactsCopy(session);
  // "Could not say" is not "none saved": computing then would ask the price source for facts nobody can keep.
  if (facts === 'unreadable') return null;
  if (!facts) {
    const computed = await workedOut(session);
    if (!computed.ok) {
      return NextResponse.json({ ok: false, reason: computed.reason, covered: computed.covered, listed: computed.listed }, { status: 503 });
    }
    // First one wins: what is served is what the database holds, whichever server saved it.
    if (!(await saveFactsCopy(computed.facts))) return null;
    facts = await loadFactsCopy(computed.facts.session);
    if (!facts || facts === 'unreadable') return null;
    // The database answers for this session from here on, so nothing needs holding.
    if (facts.session === session) worked = null;
  }
  const published = (await loadSavedReadFor(facts.session)) !== null;
  return NextResponse.json({ ok: true, published, ...facts });
}
