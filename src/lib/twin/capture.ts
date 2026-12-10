/**
 * Client-side attention capture for the trading twin. Fire-and-forget POST to /api/interaction,
 * deduped per page load so a re-render does not double-count. Without an account nothing is sent.
 * The server enforces auth + the opt-in consent gate; this helper never blocks or surfaces errors. No-op during SSR.
 */
import { accountSave } from '@/lib/account-save';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export interface InteractionEvent {
  eventType:
    | 'ticker_open'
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
  const key = `${ev.eventType}:${ev.entityType ?? ''}:${ev.entityId ?? ''}`;
  if (seen.has(key)) return;
  seen.add(key);
  void signedIn().then((yes) => {
    // A signed-out browser sends nothing, as the privacy page says (board row 513).
    if (!yes) return;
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
  });
}

/** Whether this browser holds a session. Read from the stored session, no network call. */
async function signedIn(): Promise<boolean> {
  try {
    const client = createSupabaseBrowserClient();
    if (!client) return false;
    const { data } = await client.auth.getSession();
    return Boolean(data.session);
  } catch {
    return false;
  }
}
