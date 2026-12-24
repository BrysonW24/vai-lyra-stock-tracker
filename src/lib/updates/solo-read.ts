/**
 * Solo's own market read (board row 154).
 *
 * The written read is published to the site with accounts; Solo has no writer and must not show
 * that one. What Solo can know is public daily prices, so it works out the figures itself: the same
 * session facts and the same engine, put into words by code. No model, no commentary.
 *
 * Worked out once per session, once more when its volume has settled, and kept in this copy's own cache
 * (`lyra:demo:` - see storePrefix).
 */
import { after } from 'next/server';
import { isStrongSetup, strongSetups } from '@/lib/strong-setups';
import { cacheGet, cacheSet } from '@/lib/cache';
import { closeOn } from '@/lib/market-story/load';
import { computeSessionFacts, currentSession, SETTLE_MS, type SessionFacts, type SessionRow } from '@/lib/updates/facts';
import { pricesOfListed } from '@/lib/scan-coverage';
import { describeMove, formatMove, moveSide } from '@/lib/updates/flat-band';
import { sessionView, type SessionView } from '@/lib/updates/session-view';
import type { FigureBlock, PublishedRead } from '@/lib/updates/store';

/**
 * The strong setups at the close, as structured rows, so Ask Lyra on Solo answers "which names are
 * strong?" from the same list Updates shows (row 560). Solo's chat otherwise sees only the sample
 * names it reprices live, which on 13 Dec left SWKS out while Updates listed it.
 */
export interface CloseSetups {
  /** The New York day of the session (YYYY-MM-DD). */
  session: string;
  strong: Array<{ symbol: string; score: number }>;
  /** Every name the read computed a session for: what "on the scan" means on Solo's Updates. */
  covered: string[];
  /** The read's figures, the ones Updates shows, so a market question is answered from them. */
  figures?: FigureBlock[];
}

/** Solo's read: the published shape, plus the setups behind its figures. */
export type SoloRead = PublishedRead & {
  closeSetups?: CloseSetups;
  view?: SessionView;
  /** Pinned before the volume had settled: to be worked out once more. */
  early?: boolean;
  /** Set when the rework from the final volume could not be done: not tried again before this time. */
  retryAt?: number;
};

const TTL = 4 * 86_400;
/** After a failed attempt, how long before the price source is asked about every name again. */
const RETRY_AFTER = 300;
/**
 * How long after a session's close a read may wait for the last names' closes before it is pinned anyway, so a
 * halted or delisted name never keeps it retrying. Yahoo's closes landed by about 1h30 after the close on 18 Dec.
 */
const SETTLE_LIMIT_MS = 4 * 3_600_000;
const NAMES_SHOWN = 12;

const change = (row: SessionRow) => (row.stock_candles[0]!.close / row.stock_candles[1]!.close - 1) * 100;
const names = (rows: SessionRow[]) => {
  const shown = rows.slice(0, NAMES_SHOWN).map((row) => row.symbol);
  return rows.length > shown.length ? `${shown.join(', ')} and ${rows.length - shown.length} more` : shown.join(', ');
};
const counted = (label: string, rows: SessionRow[]) => (rows.length ? `${label}: ${rows.length} (${names(rows)}).` : `${label}: none.`);

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export function soloFigures(facts: SessionFacts): FigureBlock[] {
  const moves = facts.rows.map((row) => ({ row, move: change(row) })).sort((a, b) => b.move - a.move);
  // Up, down or flat by the same band as the written read (flat-band.ts): a move inside it is
  // flat, so the two sites count one session the same way and no name is listed as "-0.0%".
  const up = moves.filter((item) => moveSide(item.move) === 'up');
  const down = moves.filter((item) => moveSide(item.move) === 'down').reverse();
  const line = (item: { row: SessionRow; move: number }) => `${item.row.symbol} ${describeMove(item.move)}`;
  const status = (row: SessionRow, bar: 0 | 1) => row.stock_signals[bar]!.signal_status;
  const strong = strongSetups(facts.rows, (row) => status(row, 0));
  return [
    {
      title: 'The session',
      lines: [
        pricesOfListed(facts.rows.length, facts.listed),
        `${up.length} closed higher, ${down.length} lower, ${moves.length - up.length - down.length} flat.`,
        `Middle move ${formatMove(median(moves.map((item) => item.move)))}.`,
      ],
    },
    {
      title: 'Setups at the close',
      lines: [
        counted('Strong setups', strong),
        counted('New this session', strong.filter((row) => !isStrongSetup(status(row, 1)))),
        counted('No longer strong', facts.rows.filter((row) => isStrongSetup(status(row, 1)) && !isStrongSetup(status(row, 0)))),
        counted('Watch setups', facts.rows.filter((row) => status(row, 0) === 'watchlist_setup')),
      ],
    },
    { title: 'Biggest rises', lines: up.length ? up.slice(0, 5).map(line) : ['No name closed higher.'] },
    { title: 'Biggest falls', lines: down.length ? down.slice(0, 5).map(line) : ['No name closed lower.'] },
  ];
}

export function closeSetupsOf(facts: SessionFacts): CloseSetups {
  const strong = strongSetups(facts.rows, (row) => row.stock_signals[0]!.signal_status)
    .map((row) => ({ symbol: row.symbol, score: Math.round(row.stock_signals[0]!.signal_score) }))
    .sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
  return { session: facts.session, strong, covered: facts.rows.map((row) => row.symbol).sort() };
}

export function composeSoloRead(facts: SessionFacts): SoloRead {
  return {
    kind: 'market_read',
    session: facts.session,
    factsHash: facts.hash,
    publishedAt: facts.computedAt,
    figures: soloFigures(facts),
    prose: null,
    proseNote: null,
    writer: null,
    closeSetups: closeSetupsOf(facts),
    view: sessionView(facts, 'solo'),
  };
}

let working: Promise<SoloRead | null> | null = null;

const keyFor = (session: string) => `solo-read:v3:${session}`;
/** The newest read pinned, whatever its session: shown, dated, when no session can be read yet. */
const LAST_KEY = 'solo-read:v3:last';

/** What a key holds: a pinned read, or this code's own short retry entry (`behind`), or a failed attempt. */
type Kept = SoloRead | { failed: true } | { behind: SoloRead };

/** A pinned read for `session` (any session when null), never a retry entry or a failed attempt. */
function pinned(kept: Kept | null, session: string | null): SoloRead | null {
  if (!kept || !('kind' in kept)) return null;
  return (session === null || kept.session === session) && kept.view ? kept : null;
}

/** The read kept for `session` while it was the newest one, if there is one. */
async function keptFor(session: string): Promise<SoloRead | null> {
  return pinned(await cacheGet<Kept>(keyFor(session)), session);
}

/** The newest close among a read's names: the session's close. */
function closeOf(facts: SessionFacts): number {
  return Math.max(...facts.rows.map((row) => Date.parse(row.stock_candles[0]!.candle_time)).filter(Number.isFinite));
}

/** How long a caller waits on the rework before it is given the kept read. Under soloCloseSetups' own wait. */
const REWORK_WAIT_MS = 500;
let reworking: { key: string; done: Promise<SoloRead> } | null = null;

/**
 * A read pinned soon after the close is worked out once more when the volume has settled, as the published
 * read is (refresh.ts): Yahoo revises the last day's volume, which can move a score across a band. The new
 * read is not marked `early`, so it is done once. A thinner answer, or one holding prices read before the volume
 * settled, keeps the read that is there. A slow rework never holds a caller: the kept read answers meanwhile.
 */
async function withFinalVolume(kept: SoloRead, key: string): Promise<SoloRead> {
  const now = Date.now();
  if (!kept.early || now < closeOn(kept.session).getTime() + SETTLE_MS || now < (kept.retryAt ?? 0)) return kept;
  if (reworking?.key !== key) {
    const done = rework(kept, key, now)
      .catch(() => kept)
      .finally(() => {
        if (reworking?.done === done) reworking = null;
      });
    reworking = { key, done };
    try {
      // Keeps the server alive until the rework is stored, after the reply has gone.
      after(done);
    } catch {
      // Outside a request there is nothing to keep alive.
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const meanwhile = new Promise<SoloRead>((resolve) => {
    timer = setTimeout(() => resolve(kept), REWORK_WAIT_MS);
  });
  try {
    return await Promise.race([reworking.done, meanwhile]);
  } finally {
    clearTimeout(timer);
  }
}

async function rework(kept: SoloRead, key: string, now: number): Promise<SoloRead> {
  const result = await computeSessionFacts().catch(() => null);
  if (!result?.ok || result.early?.length || result.facts.session !== kept.session || result.facts.rows.length < (kept.closeSetups?.covered.length ?? 0)) {
    await cacheSet(key, { ...kept, retryAt: now + RETRY_AFTER * 1000 }, TTL);
    return kept;
  }
  const read: SoloRead = { ...composeSoloRead(result.facts), ...(result.facts.hash === kept.factsHash ? {} : { updatedAt: result.facts.computedAt }) };
  await cacheSet(key, read, TTL);
  await cacheSet(LAST_KEY, read, TTL);
  return read;
}

async function work(): Promise<SoloRead | null> {
  const session = await currentSession();
  if (!session) return null;
  // v2: the figures' wording changed (a flat band, the word "flat"). A read kept under v1 carries
  // the old count and would otherwise be shown until its session is replaced.
  // v3: the read carries its close setups for Ask Lyra (row 560); a v2 read has none.
  const key = keyFor(session);
  const kept = await cacheGet<Kept>(key);
  // A kept read is only good if it is for the session it is kept under. One that is not (kept by an
  // older build, or written while prices were behind) is worked out again, not shown for days.
  // A `behind` wrapper is this code's own short retry entry (below), good only for its few minutes.
  if (kept && 'behind' in kept) return kept.behind;
  // One kept by a build without the rows is worked out again, so the page draws them.
  if (kept && 'failed' in kept) return null;
  if (kept && kept.session === session && kept.view) return withFinalVolume(kept, key);
  const result = await computeSessionFacts();
  const read = result.ok ? composeSoloRead(result.facts) : null;
  // Row 492: on 10 Dec this kept a read of Friday 4 December for four days under the key for the 9th,
  // because Yahoo had briefly served old bars for most names. A read the names did not agree on the
  // newest session for is shown (its date is on it) but asked again in minutes, never pinned.
  const current = read !== null && read.session === session;
  // A session's figures change once at most, when its volume settles (withFinalVolume). While the newest session's closes are still coming in, a
  // read worked out again for the session before counts only the names not yet on the newer one: on 18 Dec
  // Wed 16 Dec read 62 names and 4 strong setups at 03:08, then 51 names and 3 at 09:28, SWKS gone, as
  // Thursday's closes landed name by name. The read kept for that session when it was the newest is shown.
  // Between the two, neither session may reach the coverage a read needs: the newest one pinned is shown, dated.
  const last = read === null ? pinned(await cacheGet<Kept>(LAST_KEY), null) : null;
  const shown = read !== null && !current ? ((await keptFor(read.session)) ?? read) : (read ?? (last && last.session < session ? last : null));
  // A read of the newest session is pinned only once its names have stopped arriving: while any name with a
  // price is still on the session before, it is asked again in minutes (a count that grows, never one pinned
  // short), until a few hours after the close, when a name that never arrives (halted, delisted) stops holding it.
  const settling = current && result.ok && (result.waiting?.length ?? 0) > 0 && Date.now() < closeOf(result.facts) + SETTLE_LIMIT_MS;
  const pin = current && !settling;
  // Early by the clock, or because the price source still holds a name's prices from before the volume settled:
  // a first read made hours after the close can be handed those, and is worked out once more like any other.
  const early = pin && (Date.now() < closeOn(session).getTime() + SETTLE_MS || (result.ok && (result.early?.length ?? 0) > 0));
  await cacheSet(key, shown === null ? { failed: true } : pin ? (early ? { ...shown, early } : shown) : { behind: shown }, pin ? TTL : RETRY_AFTER);
  if (pin) await cacheSet(LAST_KEY, shown, TTL);
  return shown;
}

/** The read of the newest completed US session, or null when its prices cannot be read. */
export function loadSoloRead(): Promise<SoloRead | null> {
  working ??= work()
    .catch(() => null)
    .finally(() => {
      working = null;
    });
  return working;
}

/**
 * The close setups Updates shows on Solo, for Ask Lyra. A chat does not wait on a cold read of every
 * name's prices: past `waitMs` it answers without them (the read keeps working for the next ask).
 */
export async function soloCloseSetups(waitMs = 1_500, load: () => Promise<SoloRead | null> = loadSoloRead): Promise<CloseSetups | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), waitMs);
  });
  try {
    const read = await Promise.race([load().catch(() => null), late]);
    return read?.closeSetups ? { ...read.closeSetups, figures: read.figures } : null;
  } finally {
    clearTimeout(timer);
  }
}
