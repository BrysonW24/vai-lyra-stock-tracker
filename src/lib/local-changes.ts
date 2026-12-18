/**
 * Solo's "Changes Lyra made": the watchlist and portfolio adds a reader confirmed in Ask, kept in this
 * browser beside the watchlist, holdings and trade log they changed. Trades need no copy here: the
 * device trade log already marks an Ask trade with source 'chat'. Never synced, never a secret; the
 * device clear removes it with the rest of the `lyra.` keys.
 */
import { buildChanges, type AddRecord, type MadeChange, type TargetNow } from '@/lib/changes/made';
import { loadLocalHoldings, removeLocalHolding } from '@/lib/local-portfolio';
import { loadLocalTradeLogs, undoLocalTradeLog } from '@/lib/local-trades';
import { loadLocalWatchlist, removeLocalWatchItem } from '@/lib/local-watchlist';

export const LOCAL_CHANGES_KEY = 'lyra.changes';
/** The newest 50 are kept; an older one drops off when a new one is noted. */
export const LOCAL_CHANGES_LIMIT = 50;

const SYMBOL_RE = /^[A-Z0-9.-]{1,12}$/;

export interface LocalChange {
  id: string;
  kind: 'add_watchlist' | 'add_portfolio';
  symbol: string;
  quantity?: number;
  price?: number;
  at: string;
  undoneAt?: string;
}

function positive(value: unknown): number | undefined {
  const number = Number(value);
  return value !== undefined && value !== null && Number.isFinite(number) && number > 0 ? number : undefined;
}

function normalise(input: unknown): LocalChange | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Partial<LocalChange>;
  const symbol = String(raw.symbol ?? '').toUpperCase().trim();
  if (typeof raw.id !== 'string' || !raw.id || !SYMBOL_RE.test(symbol)) return null;
  if (raw.kind !== 'add_watchlist' && raw.kind !== 'add_portfolio') return null;
  if (typeof raw.at !== 'string' || Number.isNaN(Date.parse(raw.at))) return null;
  const quantity = positive(raw.quantity);
  const price = positive(raw.price);
  return {
    id: raw.id, kind: raw.kind, symbol, at: raw.at,
    ...(quantity !== undefined ? { quantity } : {}),
    ...(price !== undefined ? { price } : {}),
    ...(typeof raw.undoneAt === 'string' && !Number.isNaN(Date.parse(raw.undoneAt)) ? { undoneAt: raw.undoneAt } : {}),
  };
}

export function loadLocalChanges(): LocalChange[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(LOCAL_CHANGES_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.map(normalise).filter((change): change is LocalChange => change !== null) : [];
  } catch {
    return [];
  }
}

function save(changes: LocalChange[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const newest = [...changes].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, LOCAL_CHANGES_LIMIT);
    window.localStorage.setItem(LOCAL_CHANGES_KEY, JSON.stringify(newest));
    return true;
  } catch {
    return false;
  }
}

/**
 * Note an add the reader confirmed in Ask. Returns it, or null when it could not be kept. Never throws:
 * Ask calls it after the add itself is saved, and a note that fails must never undo or block that add.
 */
export function noteLocalChange(input: { kind: LocalChange['kind']; symbol: string; quantity?: number; price?: number }): LocalChange | null {
  try {
    const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `change-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const change = normalise({ ...input, id, at: new Date().toISOString() });
    if (!change) return null;
    return save([change, ...loadLocalChanges()]) ? change : null;
  } catch {
    return null;
  }
}

/** Mark the newest open add of this name as undone (Ask's own Undo, or Undo on the changes page). Never throws. */
export function markLocalChangeUndone(kind: LocalChange['kind'], symbol: string): void {
  try {
    const upper = symbol.toUpperCase().trim();
    const changes = loadLocalChanges();
    const newest = changes
      .filter((change) => change.kind === kind && change.symbol === upper && !change.undoneAt)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    if (!newest) return;
    save(changes.map((change) => (change.id === newest.id ? { ...change, undoneAt: new Date().toISOString() } : change)));
  } catch {
    // The list keeps the change as done; the page then says the name is no longer there.
  }
}

/** This browser's changes, by the same rules as an account. Solo rows are keyed by symbol. */
export function soloMadeChanges(): MadeChange[] {
  const targets = new Map<string, TargetNow>();
  for (const item of loadLocalWatchlist()) targets.set(`add_watchlist:${item.symbol}`, { active: true });
  for (const holding of loadLocalHoldings()) {
    targets.set(`add_portfolio:${holding.symbol}`, { active: true, quantity: holding.quantity, price: holding.averageBuyPrice });
  }
  const adds = loadLocalChanges().map((change): AddRecord => ({
    id: change.id, kind: change.kind, symbol: change.symbol, quantity: change.quantity ?? null, price: change.price ?? null,
    target: `${change.kind}:${change.symbol}`, at: change.at, undoneAt: change.undoneAt ?? null,
  }));
  return buildChanges({ adds, trades: loadLocalTradeLogs(), targets });
}

/** Undo one change on this device. Says what undo left alone, or why it refused. */
export function undoSoloChange(change: MadeChange): { ok: boolean; error?: string; note?: string } {
  if (change.kind === 'log_trade') return undoLocalTradeLog(change.id);
  const removed = change.kind === 'add_watchlist' ? removeLocalWatchItem(change.symbol) : removeLocalHolding(change.symbol);
  if (!removed) return { ok: false, error: 'This browser could not save the change, so nothing was undone.' };
  markLocalChangeUndone(change.kind, change.symbol);
  return { ok: true };
}
