/**
 * The AI usage record as the operator reads it: the `ai_runs` table every instance and every worker
 * writes to. With no service role (local dev, a self-host without one) there is only what this
 * process has seen, and `scope` says which of the two the caller is looking at.
 *
 * Only the columns and payload keys the report needs are selected: the payloads also hold message
 * text, which is neither wanted here nor worth the egress.
 */
import { inMemoryAiRunStore, type AiRunRecord, type AiRunStatus } from '@/lib/ai/audit';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export const HISTORY_DAYS = 30;
const HISTORY_LIMIT = 2000;

export type RunScope = 'database' | 'process' | 'unavailable';

export interface RunHistory {
  scope: RunScope;
  records: AiRunRecord[];
  /** The newest HISTORY_LIMIT rows only: there were more. */
  truncated: boolean;
}

const COLUMNS = [
  'id',
  'agent_name',
  'model_provider',
  'model_name',
  'prompt_version',
  'status',
  'error_message',
  'created_at',
  'latency:output_payload->latencyMs',
  'flags:output_payload->injectionFlags',
  'tokens_in:output_payload->inputTokens',
  'tokens_out:output_payload->outputTokens',
  'cost:output_payload->costUsd',
  'worker_tokens_in:output_payload->input_tokens',
  'worker_tokens_out:output_payload->output_tokens',
  'worker_cost:output_payload->cost_usd',
].join(', ');

const number = (...values: unknown[]): number | null => {
  const found = values.find((value) => typeof value === 'number' && Number.isFinite(value));
  return (found as number | undefined) ?? null;
};

/** The workers' ledger says `ok`, `note` or `fallback`; older rows say `completed`. */
function statusOf(raw: unknown): AiRunStatus {
  if (raw === 'ok' || raw === 'note' || raw === 'completed') return 'ok';
  if (raw === 'refused' || raw === 'validation_failed') return raw;
  return 'error';
}

export function toRunRecord(row: Record<string, unknown>): AiRunRecord {
  return {
    id: String(row.id ?? ''),
    userId: '',
    agentName: String(row.agent_name ?? 'unknown') as AiRunRecord['agentName'],
    promptVersion: row.prompt_version ? String(row.prompt_version) : undefined,
    provider: String(row.model_provider ?? 'none') as AiRunRecord['provider'],
    model: String(row.model_name ?? ''),
    inputHash: '',
    outputHash: null,
    toolsUsed: [],
    // On a run that passed, these are warnings and cut figures, not blocks.
    injectionFlags: row.status === 'refused' && Array.isArray(row.flags) ? (row.flags as string[]) : [],
    validationErrors: [],
    citationCount: 0,
    status: statusOf(row.status),
    refusalReason: row.error_message ? String(row.error_message) : null,
    latencyMs: number(row.latency),
    inputTokens: number(row.tokens_in, row.worker_tokens_in),
    outputTokens: number(row.tokens_out, row.worker_tokens_out),
    costUsd: number(row.cost, row.worker_cost),
    createdAt: String(row.created_at ?? ''),
  };
}

export async function loadRunHistory(now: Date = new Date()): Promise<RunHistory> {
  const client = createSupabaseAdminClient();
  if (!client) return { scope: 'process', records: [...inMemoryAiRunStore.list()], truncated: false };
  const since = new Date(now.getTime() - HISTORY_DAYS * 86_400_000).toISOString();
  const { data, error } = await client
    .from('ai_runs')
    .select(COLUMNS)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(HISTORY_LIMIT);
  // A failed read is not "no runs": the page must say it could not look.
  if (error) {
    console.error('ai_runs read failed', error.message);
    return { scope: 'unavailable', records: [], truncated: false };
  }
  const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
  return { scope: 'database', records: rows.map(toRunRecord), truncated: rows.length === HISTORY_LIMIT };
}
