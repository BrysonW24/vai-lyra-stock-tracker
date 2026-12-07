import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/supabase/server';
import { loadRunHistory } from '@/lib/ai/run-history';
import { isFounder } from '@/lib/auth/founder';
import { aggregateAiRuns } from '@/lib/ai/metrics';
import { providerBreakerStatus } from '@/lib/ai/gateway';
import { RECOVERY_MODEL_META } from '@/lib/ml/recovery-probability';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * AI operational metrics - the same report /ai-ops draws, as JSON, over the last 30 days of the
 * ai_runs table. No secrets and no prompts. Founders only.
 */
export async function GET() {
  const user = await getSessionUser().catch(() => null);
  if (!user) return NextResponse.json({ ok: false, reason: 'unauthorized' }, { status: 401 });
  if (!isFounder(user.email)) return NextResponse.json({ ok: false, reason: 'forbidden' }, { status: 403 });

  const history = await loadRunHistory();
  const report = aggregateAiRuns(history.records);
  return NextResponse.json({
    ok: true,
    scope: history.scope,
    truncated: history.truncated,
    report,
    resilience: {
      breakers: providerBreakerStatus(),
      config: { backpressureMaxConcurrent: 6, retryMaxAttempts: 3, attemptTimeoutMs: 30_000 },
    },
    model: RECOVERY_MODEL_META,
  });
}
