'use client';

/**
 * Client store for usage - the thin localStorage wrapper around the pure model in `usage.ts`. All
 * data stays on the device (private by design). Every access is guarded so SSR and private-mode
 * browsers degrade to a no-op instead of throwing.
 */
import {
  emptyUsage,
  normaliseUsage,
  recordSession,
  recordVisit,
  accrueDwell,
  recordAiRequest,
  type UsageRecord,
} from '@/lib/usage';
import { normalizeSurface, surfaceLabelFor } from '@/lib/surfaces';

const KEY = 'lyra.usage.v1';
const SESSION_FLAG = 'lyra.usage.session';

const nowISO = () => new Date().toISOString();

export function getUsage(): UsageRecord {
  if (typeof window === 'undefined') return emptyUsage(nowISO());
  try {
    const raw = window.localStorage.getItem(KEY);
    return normaliseUsage(raw ? JSON.parse(raw) : null, nowISO());
  } catch {
    return emptyUsage(nowISO());
  }
}

/** False when this browser's storage did not open, or what it holds is not a record. A browser with nothing kept reads fine. */
export function usageReadable(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}

function save(rec: UsageRecord): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rec));
  } catch {
    /* storage full / private mode - usage is best-effort, never blocks the app */
  }
}

/**
 * Count one session per browser session (deduped via sessionStorage). It also marks when this record
 * began counting only active time; an older record keeps every count it has, and the mark is what
 * lets /usage say its earlier times may be too long.
 */
export function ensureSession(): void {
  if (typeof window === 'undefined') return;
  try {
    const rec = getUsage();
    const marked = rec.activeSince ? rec : { ...rec, activeSince: nowISO() };
    if (window.sessionStorage.getItem(SESSION_FLAG)) {
      if (marked !== rec) save(marked);
      return;
    }
    window.sessionStorage.setItem(SESSION_FLAG, '1');
    save(recordSession(marked, nowISO()));
  } catch {
    /* no-op */
  }
}

/** A new session after thirty minutes away (src/lib/active-time.ts), in the same browser session. */
export function startNewSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SESSION_FLAG, '1');
    save(recordSession(getUsage(), nowISO()));
  } catch {
    /* no-op */
  }
}

/** Record a visit to a surface, crediting `dwellMs` spent on the previous surface. */
export function recordSurfaceVisit(pathname: string, dwellMs: number): void {
  const surface = normalizeSurface(pathname);
  save(recordVisit(getUsage(), surface, dwellMs, nowISO(), surfaceLabelFor(surface)));
}

/** Credit dwell to the current surface without a new visit (page hide / unload). */
export function accrueSurfaceDwell(pathname: string, dwellMs: number): void {
  const surface = normalizeSurface(pathname);
  save(accrueDwell(getUsage(), surface, dwellMs, nowISO()));
}

/** Count one AI question/request. Called from every client AI request site. */
export function bumpAiUsage(): void {
  save(recordAiRequest(getUsage(), nowISO()));
}

/** Wipe the local usage record (the user's own data, their choice to clear). */
export function clearUsage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* no-op */
  }
}
