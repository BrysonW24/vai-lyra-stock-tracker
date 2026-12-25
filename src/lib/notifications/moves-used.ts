/**
 * A holding's move comes up once and never again: its key has no date (`portfolio_price_move:NVDA:up:5`, alert_engine.py),
 * and dispatch.ts drops a key it already holds, whether that alert was sent or held back. So a screen that promises the
 * next alert has to know which moves are used.
 *
 * A move also holds back every smaller one the same way for 30 days: a holding told it is up 10% is not then told it is
 * up 5% (covering_alert_types and cooldown_hours, alert_engine.py). The scanner counts them from its own alert log,
 * which gets its row when the router takes the event, so the event's own time starts the same 30 days.
 */
const KEY = /^portfolio_price_move:(.+):(up|down):(\d+)$/;
/** Well past what one account can use (eight a holding). A list this long may be cut short, so it is not trusted. */
const MOST = 1000;

const HOLDS_BACK_MS = 30 * 86_400_000;

/** A used move, its size signed. `recent`: it came up in the last 30 days, so it still holds the smaller ones back. */
export interface MoveUsed { step: number; recent: boolean }
/** By ticker: `{ NVDA: [{ step: 10, recent: true }] }`. */
export type MovesUsed = Record<string, MoveUsed[]>;

export function movesUsed(rows: readonly { dedupe_key?: unknown; created_at?: unknown }[], now: number): MovesUsed {
  const used: MovesUsed = {};
  for (const { dedupe_key: key, created_at: at } of rows) {
    const [, symbol, way, size] = (typeof key === 'string' && KEY.exec(key)) || [];
    if (!symbol) continue;
    // A time that cannot be read counts as recent: the screen then promises less, never more.
    const old = typeof at === 'string' && now - Date.parse(at) > HOLDS_BACK_MS;
    (used[symbol.toUpperCase()] ??= []).push({ step: way === 'up' ? Number(size) : -Number(size), recent: !old });
  }
  return used;
}

/** Which of a holding's sizes can still be sent, which are used, and which a bigger recent move holds back. */
export function sortMoves(sizes: readonly number[], used: readonly MoveUsed[]): { open: number[]; used: number[]; heldBack: number[] } {
  const isUsed = (size: number) => used.some(({ step }) => step === size);
  const isHeld = (size: number) => used.some(({ step, recent }) => recent && Math.sign(step) === Math.sign(size) && Math.abs(step) > Math.abs(size));
  return {
    open: sizes.filter((size) => !isUsed(size) && !isHeld(size)),
    used: sizes.filter(isUsed),
    heldBack: sizes.filter((size) => !isUsed(size) && isHeld(size)),
  };
}

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- the Supabase client's builder types are not exported usefully */
type Db = { from: (table: string) => any };

/** The reader's own used moves, through their own client. Null when they could not be read: never "none used". */
export async function readMovesUsed(db: Db, userId: string, now: number = Date.now()): Promise<MovesUsed | null> {
  try {
    const { data, error } = await db
      .from('notification_events')
      .select('dedupe_key, created_at')
      .eq('user_id', userId)
      .eq('type', 'portfolio_price_move')
      .order('created_at', { ascending: false })
      .limit(MOST);
    if (error || !Array.isArray(data) || data.length >= MOST) return null;
    return movesUsed(data, now);
  } catch {
    return null;
  }
}
