import { nobodySignedIn } from '@/lib/auth/sign-in-check';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { findingsFromEvents, type FindingLifecycle, type NotificationEventRow } from './from-events';
import type { Finding } from './types';

/**
 * Server-side live findings.  [Phase 4a]
 *
 * Reads the signed-in user's recent notification_events (RLS-scoped), projects them into Findings via
 * the pure adapter, and applies the lifecycle overlay (dismissed drop out, promoted state wins).
 * Empty in demo mode / signed-out / with no events, where the page shows labelled demo findings.
 * A failed read is `unavailable`, so samples never stand in for it.
 * A failed read of the saved statuses is reported (`statusesUnavailable`); a findings table that does not
 * exist yet (an un-migrated DB) just means there are none.
 */
export interface LiveFindings {
  findings: Finding[];
  unavailable: boolean;
  /** Set when the saved statuses (dismissals, promotions) could not be read: findings show without them. */
  statusesUnavailable?: true;
}

/** PostgREST / Postgres codes for a table that is not there: an un-migrated database has no saved statuses. */
const NO_TABLE = new Set(['42P01', 'PGRST205']);

export async function getLiveFindings(limit = 50): Promise<LiveFindings> {
  const empty = { findings: [], unavailable: false };
  const failed = { findings: [], unavailable: true };
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return empty;

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (!userData.user) return nobodySignedIn(userError) ? empty : failed;

    const { data: events, error } = await supabase
      .from('notification_events')
      .select(
        'id, type, severity, title, body, trigger_reason, evidence_refs, symbol, theme, related_entity_type, related_entity_id, relevance_score, url, payload, created_at',
      )
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) return failed;
    if (!events?.length) return empty;

    // A failed read of the saved statuses is said, not swallowed: without them a dismissed finding comes back.
    let lifecycle: FindingLifecycle[] = [];
    const { data: lc, error: lcError } = await supabase.from('findings').select('finding_key, state, dismissed_at');
    if (lc) lifecycle = lc as FindingLifecycle[];
    const findings = findingsFromEvents(events as NotificationEventRow[], lifecycle);
    if (lcError && !NO_TABLE.has(String((lcError as { code?: string }).code ?? ''))) {
      return { findings, unavailable: false, statusesUnavailable: true };
    }

    return { findings, unavailable: false };
  } catch {
    return failed;
  }
}
