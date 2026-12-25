/**
 * Demo-mode portfolio persistence.
 *
 * When Supabase isn't configured (demo mode), `/api/portfolio` is a no-op, so holdings
 * entered in onboarding or the Add-holding form have nowhere to live. This stores them
 * in the browser so the command centre can surface the user's real book instead of the
 * static demo holdings. In live (Supabase) mode this is ignored - the DB is the source
 * of truth. Browser-local only; never a secret, never synced.
 */

import { rememberTour, TOUR_BOOK_COOKIE } from '@/lib/looking-around';

export interface LocalHolding {
  symbol: string;
  quantity: number;
  averageBuyPrice: number;
  /** Brokerage / fees paid, folded into cost basis so Solo P/L matches the worker's
   *  fee-inclusive cost base (audit V4 fix). Optional; older stored books omit it. */
  brokerageFee?: number;
  purchaseDate?: string;
  notes?: string;
  /**
   * The day the shares and price were last known to be in that day's shares, YYYY-MM-DD. Set by a trade that met a
   * share split: its average then mixes old and new prices, so the price no longer says which shares it is in.
   */
  countedOn?: string;
}

/** The longest note kept with a holding on this device. */
export const NOTE_LIMIT = 500;

const KEY = 'lyra.portfolio.holdings';
const SYMBOL_RE = /^[A-Z0-9.-]{1,12}$/;

/** Fire after any local-holdings mutation so mounted views re-read without a reload. */
export const PORTFOLIO_CHANGED_EVENT = 'lyra:portfolio-changed';

export function loadLocalHoldings(): LocalHolding[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normaliseHolding).filter((h): h is LocalHolding => h !== null);
  } catch {
    return [];
  }
}

function normaliseHolding(input: unknown): LocalHolding | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Partial<LocalHolding>;
  const symbol = String(raw.symbol ?? '').toUpperCase().trim();
  const quantity = Number(raw.quantity);
  const averageBuyPrice = Number(raw.averageBuyPrice);
  if (
    !SYMBOL_RE.test(symbol) ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    !Number.isFinite(averageBuyPrice) ||
    averageBuyPrice < 0
  ) {
    return null;
  }
  const brokerageFee = Number(raw.brokerageFee);
  return {
    symbol,
    quantity,
    averageBuyPrice,
    ...(Number.isFinite(brokerageFee) && brokerageFee > 0 ? { brokerageFee } : {}),
    ...(typeof raw.purchaseDate === 'string' ? { purchaseDate: raw.purchaseDate.slice(0, 32) } : {}),
    ...(typeof raw.notes === 'string' ? { notes: raw.notes.slice(0, NOTE_LIMIT) } : {}),
    ...(typeof raw.countedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.countedOn) ? { countedOn: raw.countedOn } : {}),
  };
}

/**
 * Look around: which holdings a visitor with no account is shown, the sample book or the ones kept on this
 * device. Nothing is stored until they tap the switch; until then it is their own once one is kept here.
 */
export type TourBook = 'sample' | 'mine';
const TOUR_BOOK_KEY = 'lyra.tour.book';
/** Fired by a tap on the switch, carrying the choice, so a browser that keeps nothing still shows it. */
export const TOUR_BOOK_EVENT = 'lyra:tour-book';

export function loadTourBook(): TourBook {
  if (typeof window === 'undefined') return 'sample';
  let chosen: string | null = null;
  try {
    chosen = window.localStorage.getItem(TOUR_BOOK_KEY);
  } catch {
    // Private mode: fall through to what is kept here.
  }
  if (chosen === 'sample' || chosen === 'mine') return chosen;
  return loadLocalHoldings().length > 0 ? 'mine' : 'sample';
}

export function chooseTourBook(book: TourBook): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOUR_BOOK_KEY, book);
  } catch {
    // Private mode: the event below still shows it for this page.
  }
  window.dispatchEvent(new CustomEvent<TourBook>(TOUR_BOOK_EVENT, { detail: book }));
}

function persist(holdings: LocalHolding[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const before = loadLocalHoldings().length;
    window.localStorage.setItem(KEY, JSON.stringify(holdings));
    // A holding just kept here is what the visitor came to see: an earlier tap on Sample no longer hides it.
    // Kept as a choice of Mine, so it stays Mine when the last holding is removed (look-around-v3.html:
    // "it stays where the visitor left it"), and frame 3 shows, not the sample.
    if (holdings.length > before) window.localStorage.setItem(TOUR_BOOK_KEY, 'mine');
    window.dispatchEvent(new Event(PORTFOLIO_CHANGED_EVENT));
    if (holdings.length > before) tellServer();
    return true;
  } catch {
    return false;
  }
}

/**
 * The same choice of Mine as a cookie, so the next page the server draws is already Mine and does not change after
 * it shows. It is no part of the save: where a cookie cannot be written the holding is kept all the same, and the
 * next page changes to Mine once the app starts, as it did before.
 */
function tellServer(): void {
  try {
    rememberTour(TOUR_BOOK_COOKIE, 'mine');
  } catch {
    // Kept in this browser; only the server's first drawing goes without it.
  }
}

/** Replace the whole local book (used by onboarding finish). */
export function saveLocalHoldings(holdings: LocalHolding[]): boolean {
  return persist(holdings.map(normaliseHolding).filter((h): h is LocalHolding => h !== null));
}

/** Add or replace a single holding by symbol (used by the Add-holding form). */
export function addLocalHolding(holding: LocalHolding): boolean {
  const cleaned = normaliseHolding(holding);
  if (!cleaned) return false;
  const all = loadLocalHoldings();
  const old = all.find((h) => h.symbol === cleaned.symbol);
  // A form that changed only the note, the fee or the day leaves the shares as they were counted.
  if (old?.countedOn && !cleaned.countedOn && old.quantity === cleaned.quantity && old.averageBuyPrice === cleaned.averageBuyPrice) cleaned.countedOn = old.countedOn;
  const next = all.filter((h) => h.symbol !== cleaned.symbol);
  next.push(cleaned);
  return persist(next);
}

/** Remove a single holding by symbol (local undo path). */
export function removeLocalHolding(symbol: string): boolean {
  const upper = String(symbol).toUpperCase().trim();
  return persist(loadLocalHoldings().filter((h) => h.symbol !== upper));
}

/** True once a list of holdings has been kept on this device. One the person has since emptied counts. */
export function keepsHoldingsHere(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}
