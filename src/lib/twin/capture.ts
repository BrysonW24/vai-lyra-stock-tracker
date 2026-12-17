/**
 * Client-side attention capture for the trading twin. Fire-and-forget POST to /api/interaction,
 * deduped per page load so a re-render does not double-count. Without an account nothing is sent.
 * The server enforces auth + the opt-in consent gate; this helper never blocks or surfaces errors. No-op during SSR.
 */
import { accountSave } from '@/lib/account-save';
import { saveLocalRecent } from '@/lib/recent-tickers';
import { isSupabaseConfigured } from '@/lib/supabase/client';

export interface InteractionEvent {
  eventType:
    | 'ticker_open'
    | 'ticker_search'
    | 'theme_open'
    | 'convergence_expand'
    | 'drawer_open'
    | 'buy_review_shown'
    | 'notification_open'
    | 'lifecycle_inspect'
    | 'session_open'
    | 'filter_apply';
  entityType?: 'ticker' | 'theme' | 'convergence' | 'signal' | 'notification' | 'candidate';
  entityId?: string;
  meta?: Record<string, unknown>;
}

const seen = new Set<string>();

export function captureInteraction(ev: InteractionEvent): void {
  if (typeof window === 'undefined') return;
  // Solo has no account: the tickers it opens and searches are kept in this browser only.
  if (!isSupabaseConfigured() && ev.entityType === 'ticker' && ev.entityId) {
    if (ev.eventType === 'ticker_open') saveLocalRecent(ev.entityId, 'viewed');
    if (ev.eventType === 'ticker_search') saveLocalRecent(ev.entityId, 'searched');
  }
  const key = `${ev.eventType}:${ev.entityType ?? ''}:${ev.entityId ?? ''}`;
  if (seen.has(key)) return;
  seen.add(key);
  // A signed-out browser sends nothing, as the privacy page says (board row 513).
  if (!holdsSession()) return;
  try {
    const body = JSON.stringify({ ...ev, path: window.location?.pathname });
    // keepalive lets the beacon survive an immediate navigation. Errors are intentionally swallowed.
    void accountSave('/api/interaction', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* never let capture break the UI */
  }
}

/**
 * Whether this browser holds a Supabase session: its token sits in storage under sb-<ref>-auth-token.
 * Read synchronously, no network. Storage that cannot be listed is not proof of being signed out, so
 * the server's own auth check stays the gate there.
 */
function holdsSession(): boolean {
  try {
    const storage = window.localStorage;
    if (typeof storage.length !== 'number' || typeof storage.key !== 'function') return true;
    for (let i = 0; i < storage.length; i += 1) {
      const name = storage.key(i) ?? '';
      if (/^sb-.+-auth-token$/.test(name) && storage.getItem(name)) return true;
    }
    return false;
  } catch {
    return true;
  }
}
