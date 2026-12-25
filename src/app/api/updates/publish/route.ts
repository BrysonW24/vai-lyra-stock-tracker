import { NextRequest, NextResponse } from 'next/server';
import { readTextCapped } from '@/lib/api/size-limit';
import { z } from 'zod';
import { guardProse } from '@/lib/ai/guardrails/prose';
import { checkBriefingItem, storedItem } from '@/lib/updates/briefing-check';
import { SIGNATURE_HEADER, publishSecret, verifySignature } from '@/lib/updates/publish-auth';
import {
  SESSION_RE,
  StoreUnavailableError,
  loadBriefing,
  loadFacts,
  loadFinalFacts,
  loadRead,
  loadRefreshed,
  markRefreshed,
  saveBriefing,
  saveBriefingRehearsal,
  saveFacts,
  saveRead,
  saveRehearsal,
  updatesAvailable,
  type PublishedRead,
  type StoredBriefing,
} from '@/lib/updates/store';
import type { SessionFacts } from '@/lib/updates/facts';
import { loadFactsCopy, loadSavedReadFor, saveFactsCopy, savedFacts } from '@/lib/updates/saved-facts';
import { saveReadCopy } from '@/lib/updates/saved-read';

export const dynamic = 'force-dynamic';

/**
 * Publish an update. Called by Lyra's writers on a GitHub runner (workers/stock_scanner/
 * free_daily_read.py for the market read, free_evening_briefing.py for the evening briefing), never
 * by a browser.
 *
 * The writer is trusted to compose, not to decide what is true, so the app checks before anything
 * is stored:
 *   1. THE REQUEST IS THE WRITER'S. Signed with UPDATES_PUBLISH_SECRET over a timestamp and the
 *      exact body (src/lib/updates/publish-auth.ts); a stale or altered request is refused.
 *   2. IT WAS WRITTEN FROM WHAT THE APP CAN VOUCH FOR. A market read quotes the hash of the facts
 *      the app itself served; a briefing item carries the window of page text the model was shown.
 *   3. THE WORDS PASS THE APP'S OWN GUARD. The read's prose runs through the same guardProse that
 *      checks chat, against the fact sheet; each briefing item runs through checkBriefingItem
 *      against its page window. What fails is DROPPED, never edited - the read's figures still
 *      publish, the briefing's other items still publish.
 *   4. ONE PER SESSION OR DATE. A second publish changes nothing unless it says `replace`, or it is the
 *      one rewrite from the final volume (src/lib/updates/refresh.ts), which keeps the first publish time.
 *      Publishing only stores: nothing is sent to anyone.
 *
 * A `rehearsal` is checked exactly the same way and stored where no reader looks.
 *
 * WITH THE SHARED STORE AWAY a market read is still checked in full, against the database's copy of the
 * facts the app served (src/lib/updates/saved-facts.ts), and is published to the database's copy of the
 * read, which is what the Updates page shows on such a day. No check is dropped: with no saved facts to
 * check against, the publish is refused as before. A rewrite from the final volume waits for the store.
 */
const MAX_BODY_CHARS = 240_000;

const MarketRead = z.object({
  kind: z.literal('market_read'),
  session: z.string().regex(SESSION_RE),
  factsHash: z.string().regex(/^[0-9a-f]{64}$/),
  /** The fact sheet the model was given - the grounding its prose is checked against. */
  sheet: z.string().min(1).max(30_000),
  figures: z
    .array(z.object({ title: z.string().min(1).max(160), lines: z.array(z.string().max(400)).max(24) }))
    .min(1)
    .max(12),
  prose: z.string().max(4_000).nullable(),
  proseNote: z.string().max(240).nullable().optional(),
  writer: z.object({ provider: z.string().min(1).max(40), model: z.string().min(1).max(120) }).nullable(),
  rehearsal: z.boolean().optional(),
  replace: z.boolean().optional(),
});

/** A link a reader can be given: it becomes an href, so only the web's own schemes. */
const WebLink = z.string().url().max(2_000).regex(/^https?:\/\//i);

const Source = z.object({ label: z.string().min(1).max(120), url: WebLink });

const BriefingItem = z.object({
  headline: z.string().min(1).max(200),
  lead: z.string().max(400).default(''),
  theme: z.string().max(40).default('other'),
  desk: z.string().max(20).default('news'),
  listed: z.boolean().default(false),
  exchange: z.string().max(20).default(''),
  ticker: z.string().max(12).default(''),
  what_happened: z.string().min(1).max(1_500),
  why_it_matters: z.string().min(1).max(1_500),
  risks: z.string().min(1).max(1_500),
  not_disclosed: z.string().max(800).default(''),
  sources: z.array(Source).min(1).max(3),
  lyra_symbols: z.array(z.string().max(12)).max(12).default([]),
  catch_up: z.boolean().default(false),
  /** The page window the model was shown - checked against, never stored. */
  grounding: z.string().min(1).max(12_000),
});

const Briefing = z.object({
  kind: z.literal('briefing'),
  date: z.string().regex(SESSION_RE),
  items: z.array(BriefingItem).max(12),
  writer: z.object({ provider: z.string().min(1).max(40), model: z.string().min(1).max(120) }).nullable(),
  removed: z.number().int().min(0).max(10_000).default(0),
  pagesOpened: z.number().int().min(0).max(10_000).default(0),
  candidates: z.number().int().min(0).max(100_000).default(0),
  feeds: z.number().int().min(0).max(1_000).default(0),
  funFact: z.object({ id: z.string().max(80), text: z.string().min(1).max(700), source: z.string().min(1).max(160), url: WebLink }).nullable().optional(),
  rehearsal: z.boolean().optional(),
  replace: z.boolean().optional(),
});

const Body = z.discriminatedUnion('kind', [MarketRead, Briefing]);

const refuse = (reason: string, status: number) => NextResponse.json({ ok: false, reason }, { status });

export async function POST(request: NextRequest) {
  const secret = publishSecret();
  if (!secret || !updatesAvailable()) return refuse('not_configured', 503);

  const raw = await readTextCapped(request, MAX_BODY_CHARS);
  if (raw === null) return refuse('payload_too_large', 413);
  const signature = verifySignature(secret, request.headers.get(SIGNATURE_HEADER), raw);
  if (!signature.ok) return refuse(`signature_${signature.reason}`, 401);

  let parsed: z.infer<typeof Body>;
  try {
    parsed = Body.parse(JSON.parse(raw));
  } catch {
    return refuse('bad_request', 400);
  }

  try {
    return parsed.kind === 'market_read' ? await publishRead(parsed) : await publishBriefing(parsed);
  } catch (error) {
    if (error instanceof StoreUnavailableError) return refuse('not_configured', 503);
    return refuse('error', 500);
  }
}

/** What a market read is checked against, and whether it came from the store or, with the store away, the database. */
interface Held {
  facts: SessionFacts | null;
  /** The recomputed facts, when this publish is the one rewrite from the final volume. */
  rewrite: SessionFacts | null;
  existing: PublishedRead | null;
  away: boolean;
}

async function heldInStore(session: string, factsHash: string): Promise<Held> {
  // The store answering with no facts (they are kept 14 days, or were served while it was away): the database's.
  const facts = (await loadFacts(session)) ?? (await savedFacts(session));
  const final = await loadFinalFacts(session);
  const rewrite = final && final.hash === factsHash && !(await loadRefreshed(session)) ? final : null;
  return { facts, rewrite, existing: await loadRead(session), away: false };
}

/** Null when the database cannot vouch for the session's facts either. */
async function heldInDatabase(session: string): Promise<Held | null> {
  const facts = await loadFactsCopy(session);
  if (!facts || facts === 'unreadable') return null;
  return { facts, rewrite: null, existing: await loadSavedReadFor(session), away: true };
}

async function publishRead(parsed: z.infer<typeof MarketRead>) {
  let held: Held;
  try {
    held = await heldInStore(parsed.session, parsed.factsHash);
  } catch (error) {
    if (error instanceof StoreUnavailableError) throw error;
    const saved = await heldInDatabase(parsed.session);
    // Nothing to check the read against: refused, as it was before there was a copy.
    if (!saved) throw error;
    held = saved;
  }
  const { facts, rewrite, existing } = held;
  if (!rewrite && (!facts || facts.hash !== parsed.factsHash)) return refuse('facts_mismatch', 409);

  const rehearsal = parsed.rehearsal === true;
  if (!rehearsal && !parsed.replace && !rewrite && existing) {
    return NextResponse.json({ ok: true, session: parsed.session, already: true });
  }

  // The app's own check. A read the guard would have to edit is not published as prose at all.
  let prose = parsed.prose?.trim() || null;
  let proseNote = prose ? null : (parsed.proseNote?.trim() || 'No model could write the read for this session, so only the figures are shown.');
  if (prose) {
    const guarded = guardProse(prose, [parsed.sheet]);
    if (!guarded.ok || guarded.strippedFigures.length > 0 || guarded.removedPredictions.length > 0) {
      prose = null;
      proseNote = "The written read did not pass Lyra's checks, so only the figures are shown.";
    }
  }

  const read: PublishedRead = {
    kind: 'market_read',
    session: parsed.session,
    factsHash: parsed.factsHash,
    publishedAt: rewrite && existing ? existing.publishedAt : new Date().toISOString(),
    ...(rewrite && existing ? { updatedAt: new Date().toISOString() } : {}),
    figures: parsed.figures,
    prose,
    proseNote,
    writer: prose ? parsed.writer : null,
  };
  if (rehearsal) {
    await saveRehearsal(read);
    return NextResponse.json({ ok: true, session: read.session, prose: prose !== null, rehearsal });
  }
  let storeFailed: unknown = null;
  if (held.away) storeFailed = new Error('updates store: away');
  else {
    try {
      if (rewrite) await saveFacts(rewrite);
      await saveRead(read);
      if (rewrite) await markRefreshed(parsed.session);
    } catch (error) {
      if (error instanceof StoreUnavailableError) throw error;
      // The store stopped answering between the check and the save: the database's copy is still written.
      storeFailed = error;
    }
  }
  // Last, once the publish is whole: the database's copies, for a day the store does not answer. With the
  // store answering they never fail the publish. The facts go first, so a saved read always has its figures.
  const quoted = rewrite ?? facts;
  if (quoted) await saveFactsCopy(quoted, { replace: true });
  const copied = await saveReadCopy(read);
  // Stored nowhere a reader could be shown it: not published.
  if (storeFailed && !copied) throw storeFailed;
  return NextResponse.json({ ok: true, session: read.session, prose: prose !== null, rehearsal, ...(storeFailed ? { savedOnly: true } : {}) });
}

async function publishBriefing(parsed: z.infer<typeof Briefing>) {
  const rehearsal = parsed.rehearsal === true;
  if (!rehearsal && !parsed.replace && (await loadBriefing(parsed.date))) {
    return NextResponse.json({ ok: true, date: parsed.date, already: true });
  }

  // Every item through the app's own check; the ones that fail are dropped, and counted.
  const kept: Record<string, unknown>[] = [];
  const droppedFor: Record<string, number> = {};
  for (const item of parsed.items) {
    const check = checkBriefingItem(item);
    if (check.ok) {
      kept.push(storedItem(item));
      continue;
    }
    for (const reason of check.reasons) droppedFor[reason] = (droppedFor[reason] ?? 0) + 1;
  }
  const dropped = parsed.items.length - kept.length;

  // An evening with nothing that passed is not a briefing: nothing is stored, so a later run may
  // still publish one for the date.
  if (kept.length === 0) {
    return NextResponse.json({ ok: true, date: parsed.date, items: 0, dropped, droppedFor, stored: false, rehearsal });
  }

  const publishedAt = new Date().toISOString();
  const briefing: StoredBriefing = {
    kind: 'briefing',
    date: parsed.date,
    publishedAt,
    payload: {
      date: parsed.date,
      items: kept,
      desk_notes: {},
      model: parsed.writer?.model ?? '',
      provider: parsed.writer?.provider ?? '',
      effort: '',
      searches: 0,
      fetches: parsed.pagesOpened,
      candidates: parsed.candidates,
      feeds: parsed.feeds,
      cost_usd: 0,
      removed: parsed.removed + dropped,
      fun_fact: parsed.funFact ? { text: parsed.funFact.text, source: parsed.funFact.source, url: parsed.funFact.url } : null,
      generated_at: publishedAt,
    },
  };
  if (rehearsal) await saveBriefingRehearsal(briefing);
  else await saveBriefing(briefing);
  return NextResponse.json({ ok: true, date: parsed.date, items: kept.length, dropped, droppedFor, stored: true, rehearsal });
}
