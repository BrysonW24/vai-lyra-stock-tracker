/**
 * Demo-mode watchlist persistence - the missing twin of local-portfolio.ts.
 *
 * When Supabase isn't configured, `/api/watchlist` answers {demo:true} and DROPS the
 * items, so watchlist tickers entered in onboarding silently evaporated (while the
 * getting-started banner still showed "Watchlist done"). This stores them in the
 * browser, exactly like holdings. In live (Supabase) mode this is ignored - the DB is
 * the source of truth. Browser-local only; never a secret, never synced.
 */

import { rememberTour, TOUR_NAMES_COOKIE } from '@/lib/looking-around';

export interface LocalWatchItem {
  symbol: string;
  targetBuyPrice?: number;
  /** The user's own signal-score trigger threshold. Absent on rows saved before it was
   *  persisted - buildLocalWatchlistRows falls back to the form's stated default (60). */
  targetSignalScore?: number;
  notes?: string;
  /** When targetBuyPrice was set. Absent on levels saved before it was recorded. */
  levelSetAt?: string;
}

const KEY = 'lyra.watchlist.items';
const SYMBOL_RE = /^[A-Z0-9.-]{1,12}$/;

/** Fire after any local-watchlist mutation so mounted views re-read without a reload. */
export const WATCHLIST_CHANGED_EVENT = 'lyra:watchlist-changed';
export const WATCHLIST_EDIT_EVENT = 'lyra:watchlist-edit';

export function loadLocalWatchlist(): LocalWatchItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normaliseWatchItem).filter((item): item is LocalWatchItem => item !== null);
  } catch {
    return [];
  }
}

function normaliseWatchItem(input: unknown): LocalWatchItem | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Partial<LocalWatchItem>;
  const symbol = String(raw.symbol ?? '').toUpperCase().trim();
  if (!SYMBOL_RE.test(symbol)) return null;
  const target = raw.targetBuyPrice === undefined ? undefined : Number(raw.targetBuyPrice);
  const score = raw.targetSignalScore === undefined ? undefined : Number(raw.targetSignalScore);
  return {
    symbol,
    ...(target !== undefined && Number.isFinite(target) && target > 0 ? { targetBuyPrice: target } : {}),
    ...(score !== undefined && Number.isFinite(score) && score > 0 && score <= 100
      ? { targetSignalScore: Math.round(score) }
      : {}),
    ...(typeof raw.notes === 'string' ? { notes: raw.notes.slice(0, 500) } : {}),
    ...(typeof raw.levelSetAt === 'string' && !Number.isNaN(Date.parse(raw.levelSetAt)) ? { levelSetAt: raw.levelSetAt } : {}),
  };
}

/** Add or replace a single item by symbol (used by the watch-rule form, chat, and quick actions). */
export function addLocalWatchItem(item: LocalWatchItem): boolean {
  const cleaned = normaliseWatchItem(item);
  if (!cleaned) return false;
  const rest = loadLocalWatchlist().filter((w) => w.symbol !== cleaned.symbol);
  // Adding a rule is setting its level, even when the number matches the old one.
  const stamped = cleaned.targetBuyPrice === undefined ? cleaned : { ...cleaned, levelSetAt: new Date().toISOString() };
  return saveLocalWatchlist([...rest, stamped]);
}

/** Remove a single item by symbol (local undo path). */
export function removeLocalWatchItem(symbol: string): boolean {
  const upper = String(symbol).toUpperCase().trim();
  return saveLocalWatchlist(loadLocalWatchlist().filter((w) => w.symbol !== upper));
}

/** Replace the whole local watchlist (used by onboarding finish). Deduped by symbol. */
export function saveLocalWatchlist(items: LocalWatchItem[]): boolean {
  if (typeof window === 'undefined') return false;
  const seen = new Set<string>();
  const before = new Map(loadLocalWatchlist().map((item) => [item.symbol, item]));
  // A level that has not changed keeps its date (or its lack of one); a new level is dated now.
  const dated = (item: LocalWatchItem): LocalWatchItem => {
    if (item.targetBuyPrice === undefined || item.levelSetAt) return item;
    const old = before.get(item.symbol);
    const levelSetAt = old?.targetBuyPrice === item.targetBuyPrice ? old.levelSetAt : new Date().toISOString();
    return levelSetAt ? { ...item, levelSetAt } : item;
  };
  const cleaned = items
    .map(normaliseWatchItem)
    .filter((item): item is LocalWatchItem => item !== null)
    .filter((item) => {
      if (seen.has(item.symbol)) return false;
      seen.add(item.symbol);
      return true;
    })
    .map(dated);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cleaned));
    window.dispatchEvent(new Event(WATCHLIST_CHANGED_EVENT));
  } catch {
    return false;
  }
  // Told to the server too, so the next page it draws is already the right list and does not change after it shows.
  // It is no part of the save: where a cookie cannot be written the list is kept all the same.
  try {
    rememberTour(TOUR_NAMES_COOKIE, cleaned.length > 0 ? 'mine' : 'sample');
  } catch {
    // Kept in this browser; only the server's first drawing goes without it.
  }
  return true;
}

/** True once a list of watched names has been kept on this device. One the person has since emptied counts. */
export function keepsWatchlistHere(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}
