import { getSessionUser } from '@/lib/supabase/server';
import { CallRecordPanel } from '@/components/ai-ops/CallRecordPanel';
import { ownerCalls } from '@/lib/calls/record';
import { isFounder } from '@/lib/auth/founder';
import { loadRunHistory, HISTORY_DAYS } from '@/lib/ai/run-history';
import { aggregateAiRuns } from '@/lib/ai/metrics';
import { providerBreakerStatus } from '@/lib/ai/gateway';
import { loadPoolTally } from '@/lib/ai/pool-tally';
import { loadAiUsage } from '@/lib/ai/usage';
import { examLines } from '@/lib/messaging/exam-sittings';
import { RECOVERY_MODEL_META } from '@/lib/ml/recovery-probability';
import { AiOpsDashboard, type AiOpsData } from './AiOpsDashboard';
import { ownerOnlyPage } from './OwnerOnly';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'AI Ops' };

/**
 * AI Ops - the owner's dashboard over the AI layer. Server-drawn from the last 30 days of the ai_runs
 * table, which every server instance and worker writes to, plus the shared call rollup, the free pool's
 * counts, this instance's circuit breakers, the owner's call record, the messaging exam and the
 * recovery model card. No secrets and no prompts (the audit stores hashes only). Founders only, and
 * nothing of AI Ops is read for anyone else (the app frame still reads its own dashboard data).
 */
export default async function AiOpsPage() {
  const user = await getSessionUser().catch(() => null);
  if (!user || !isFounder(user.email)) return ownerOnlyPage('AI Ops', Boolean(user));

  const history = await loadRunHistory();
  const [pool, usage, calls] = await Promise.all([
    loadPoolTally(),
    loadAiUsage(7),
    // The founder's own calls only (the page is already founder-gated); null says the read failed.
    ownerCalls(user.id),
  ]);
  const data: AiOpsData = {
    report: aggregateAiRuns(history.records),
    scope: history.scope,
    truncated: history.truncated,
    historyDays: HISTORY_DAYS,
    usage,
    pool,
    breakers: Object.entries(providerBreakerStatus()).map(([provider, s]) => ({ provider, open: s.open, failures: s.consecutiveFailures })),
    examLines: examLines(),
    model: {
      algorithm: RECOVERY_MODEL_META.algorithm,
      oosAuc: RECOVERY_MODEL_META.oosAuc,
      oosBrier: RECOVERY_MODEL_META.oosBrier,
      baselineBrier: RECOVERY_MODEL_META.baselineBrier,
      trainedAt: RECOVERY_MODEL_META.trainedAt,
      provenance: RECOVERY_MODEL_META.provenance,
    },
  };
  return <AiOpsDashboard data={data} record={<CallRecordPanel rows={calls} />} />;
}
