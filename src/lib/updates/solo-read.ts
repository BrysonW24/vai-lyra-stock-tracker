/**
 * Solo's own market read (board row 154).
 *
 * The written read is published to the site with accounts; Solo has no writer and must not show
 * that one. What Solo can know is public daily prices, so it works out the figures itself: the same
 * session facts and the same engine, put into words by code. No model, no commentary.
 *
 * Worked out once per session and kept in this copy's own cache (`lyra:demo:` - see storePrefix).
 */
import { isStrongSetup, strongSetups } from '@/lib/strong-setups';
import { cacheGet, cacheSet } from '@/lib/cache';
import { computeSessionFacts, currentSession, type SessionFacts, type SessionRow } from '@/lib/updates/facts';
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
export type SoloRead = PublishedRead & { closeSetups?: CloseSetups; view?: SessionView };

const TTL = 4 * 86_400;
/** After a failed attempt, how long before the price source is asked about every name again. */
const RETRY_AFTER = 300;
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

/** The read kept for `session` while it was the newest one, if there is one. */
async function keptFor(session: string): Promise<SoloRead | null> {
  const kept = await cacheGet<SoloRead | { failed: true } | { behind: SoloRead }>(keyFor(session));
  return kept && !('failed' in kept) && !('behind' in kept) && kept.session === session && kept.view ? kept : null;
}

async function work(): Promise<SoloRead | null> {
  const session = await currentSession();
  if (!session) return null;
  // v2: the figures' wording changed (a flat band, the word "flat"). A read kept under v1 carries
  // the old count and would otherwise be shown until its session is replaced.
  // v3: the read carries its close setups for Ask Lyra (row 560); a v2 read has none.
  const key = keyFor(session);
  const kept = await cacheGet<SoloRead | { failed: true } | { behind: SoloRead }>(key);
  // A kept read is only good if it is for the session it is kept under. One that is not (kept by an
  // older build, or written while prices were behind) is worked out again, not shown for days.
  // A `behind` wrapper is this code's own short retry entry (below), good only for its few minutes.
  if (kept && 'behind' in kept) return kept.behind;
  // One kept by a build without the rows is worked out again, so the page draws them.
  if (kept && ('failed' in kept || (kept.session === session && kept.view))) return 'failed' in kept ? null : kept;
  const result = await computeSessionFacts();
  const read = result.ok ? composeSoloRead(result.facts) : null;
  // Row 492: on 10 Dec this kept a read of Friday 4 December for four days under the key for the 9th,
  // because Yahoo had briefly served old bars for most names. A read the names did not agree on the
  // newest session for is shown (its date is on it) but asked again in minutes, never pinned.
  const current = read !== null && read.session === session;
  // A closed session's figures never change. While the newest session's closes are still coming in, a
  // read worked out again for the session before counts only the names not yet on the newer one: on 18 Dec
  // Wed 16 Dec read 62 names and 4 strong setups at 03:08, then 51 names and 3 at 09:28, SWKS gone, as
  // Thursday's closes landed name by name. The read kept for that session when it was the newest is shown.
  const shown = read !== null && !current ? ((await keptFor(read.session)) ?? read) : read;
  await cacheSet(key, shown === null ? { failed: true } : current ? shown : { behind: shown }, current ? TTL : RETRY_AFTER);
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
