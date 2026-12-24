/**
 * Demo -> account carryover snapshot.
 *
 * When a visitor explores the read-only demo tour on a CONFIGURED (prod) deployment, they build a
 * full setup - strategy, market universe, watchlist, portfolio, capital, alert preferences - that
 * is saved locally (the tour is session-less, so nothing hits the cloud). This snapshot preserves
 * that ENTIRE setup across the sign-up boundary so the account onboarding can rehydrate it in one
 * tap, instead of forcing a from-scratch (or holdings-only) re-entry.
 *
 * It is deliberately distinct from onboarding-progress (a resume checkpoint that is CLEARED on
 * completion): this snapshot is written AT demo completion and SURVIVES, until a real account save
 * consumes and clears it. Per-device localStorage; the durable per-user mirror is the account.
 *
 * Only meaningful on a configured deployment - the Solo (unconfigured) build has no account to
 * carry into, so callers gate on isSupabaseConfigured() before writing.
 */
import { keepsHoldingsHere, loadLocalHoldings } from '@/lib/local-portfolio';
import { keepsWatchlistHere, loadLocalWatchlist } from '@/lib/local-watchlist';
import type { OnboardingState, PortfolioHolding, WatchlistItem } from '@/lib/onboarding';

const KEY = 'lyra_demo_carryover_v1';

interface CarryoverEnvelope {
  savedAt: string;
  state: OnboardingState;
}

/** Snapshot the full onboarding state. Returns false if storage is unavailable (private mode/quota). */
export function saveDemoCarryover(state: OnboardingState, savedAt: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const envelope: CarryoverEnvelope = { savedAt, state };
    window.localStorage.setItem(KEY, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

/**
 * Read the snapshot back. Returns null when absent or shape-invalid - the two required arrays
 * (watchlist, portfolio) must be present, so a corrupt/partial value degrades to "no carryover"
 * rather than crashing the onboarding mount.
 */
export function loadDemoCarryover(): OnboardingState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CarryoverEnvelope>;
    const state = parsed?.state as OnboardingState | undefined;
    if (!state || !Array.isArray(state.watchlist) || !Array.isArray(state.portfolio) || typeof state.path !== 'string') {
      return null;
    }
    return state;
  } catch {
    return null;
  }
}

/** Cheap presence check for the mount branch. */
export function hasDemoCarryover(): boolean {
  return loadDemoCarryover() !== null;
}

/** Drop the snapshot once a real account save has consumed it (or on an explicit reset). */
export function clearDemoCarryover(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* best-effort: a failed clear is harmless, the next real save clears again */
  }
}

const code = (symbol: string) => symbol.toUpperCase().trim();

function holdingsHere(): PortfolioHolding[] {
  return loadLocalHoldings().map(({ symbol, quantity, averageBuyPrice, brokerageFee, purchaseDate, notes }) => ({
    symbol,
    quantity,
    averageBuyPrice,
    ...(brokerageFee ? { brokerageFee } : {}),
    purchaseDate,
    notes,
  }));
}

/** `asked` holds what setup knows of a name and the device does not: its price-move alerts. */
function namesHere(asked: WatchlistItem[] = []): WatchlistItem[] {
  const known = new Map(asked.map((item) => [code(item.symbol), item]));
  return loadLocalWatchlist().map(({ symbol, targetBuyPrice, targetSignalScore, notes }) => ({
    ...known.get(symbol),
    symbol,
    targetBuyPrice,
    targetSignalScore,
    notes,
  }));
}

/**
 * A finished setup from Look around, with the holdings and names this device keeps NOW. The snapshot is from the
 * moment setup ended: a visitor who then loaded a broker file, or removed a name, would sign up with the old lists.
 * Setup writes its own lists to the device too, so the device has all of them. A list it never kept is the snapshot's.
 */
export function withDeviceLists(carried: OnboardingState): OnboardingState {
  const state = { ...carried, broughtFromDevice: true };
  if (keepsHoldingsHere()) state.portfolio = holdingsHere();
  if (keepsWatchlistHere()) {
    state.watchlist = namesHere(carried.watchlist);
    const kept = new Set(state.watchlist.map((item) => code(item.symbol)));
    // Names typed under Markets were put on the watchlist here: one since removed is not added again.
    if (state.marketUniverse) {
      state.marketUniverse = { ...state.marketUniverse, customTickers: (state.marketUniverse.customTickers ?? []).filter((symbol) => kept.has(code(symbol))) };
    }
  }
  return state;
}

const HAVE_STEP = { markets: 3, watchlist: 4, holdings: 5 } as const;

/**
 * look-around-v3.html, frame 8: a new account's setup asks only what it does not have. Holdings brought from
 * this device are not asked for again, and neither are the markets: Lyra takes those from what is held and
 * leaves the company sizes at every size. Names brought are not asked for again. Each counts as answered, so
 * none waits on Home. With nothing brought, the run is as it was.
 */
export function haveFromDevice(run: OnboardingState): OnboardingState {
  const have: NonNullable<OnboardingState['have']> = [];
  if (run.portfolio.length > 0) have.push('markets', 'holdings');
  if (run.watchlist.length > 0) have.push('watchlist');
  if (!have.length) return run;
  return { ...run, have, completedSteps: Array.from(new Set([...run.completedSteps, ...have.map((beat) => HAVE_STEP[beat])])) };
}

/** The markets what is held trades on, in words: "ASX", "US" or "ASX and US". */
export function marketsHeld(symbols: string[]): string {
  const asx = symbols.some((symbol) => code(symbol).endsWith('.AX'));
  const us = symbols.some((symbol) => !code(symbol).endsWith('.AX'));
  return asx && us ? 'ASX and US' : asx ? 'ASX' : 'US';
}

/**
 * A setup not yet finished, begun new or on Look around: what this device keeps is added to what is typed so far.
 * Done once a run, so a holding the person takes off the list is not put back when the page is opened again.
 */
export function addDeviceLists(run: OnboardingState): OnboardingState {
  if (run.broughtFromDevice) return run;
  const holdings = holdingsHere();
  const names = namesHere(run.watchlist);
  const held = new Set(holdings.map((holding) => code(holding.symbol)));
  const watched = new Set(names.map((item) => code(item.symbol)));
  return {
    ...run,
    broughtFromDevice: true,
    portfolio: [...holdings, ...run.portfolio.filter((holding) => !held.has(code(holding.symbol)))],
    watchlist: [...names, ...run.watchlist.filter((item) => !watched.has(code(item.symbol)))],
  };
}
