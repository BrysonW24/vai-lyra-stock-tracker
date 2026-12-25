/**
 * A holding's move comes up once and never again: its key has no date (`portfolio_price_move:NVDA:up:5`, alert_engine.py),
 * and dispatch.ts drops a key it already holds, whether that alert was sent or held back. So a screen that promises the
 * next alert has to know which moves are used.
 */
const KEY = /^portfolio_price_move:(.+):(up|down):(\d+)$/;
/** Well past what one account can use (eight a holding). A list this long may be cut short, so it is not trusted. */
const MOST = 1000;

/** Used move sizes by ticker, signed: `{ NVDA: [5, -10] }`. */
export type MovesUsed = Record<string, number[]>;

export function movesUsed(keys: readonly unknown[]): MovesUsed {
  const used: MovesUsed = {};
  for (const key of keys) {
    const [, symbol, way, size] = (typeof key === 'string' && KEY.exec(key)) || [];
    if (symbol) (used[symbol.toUpperCase()] ??= []).push(way === 'up' ? Number(size) : -Number(size));
  }
  return used;
}

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- the Supabase client's builder types are not exported usefully */
type Db = { from: (table: string) => any };

/** The reader's own used moves, through their own client. Null when they could not be read: never "none used". */
export async function readMovesUsed(db: Db, userId: string): Promise<MovesUsed | null> {
  try {
    const { data, error } = await db
      .from('notification_events')
      .select('dedupe_key')
      .eq('user_id', userId)
      .eq('type', 'portfolio_price_move')
      .order('created_at', { ascending: false })
      .limit(MOST);
    if (error || !Array.isArray(data) || data.length >= MOST) return null;
    return movesUsed(data.map((row: { dedupe_key?: unknown }) => row.dedupe_key));
  } catch {
    return null;
  }
}
