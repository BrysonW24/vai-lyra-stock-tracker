import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn();
const client = vi.fn();
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => client() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));

import { aggregateAiRuns } from '@/lib/ai/metrics';
import { loadRunHistory } from '@/lib/ai/run-history';
import { asksAboutHistory, formatReaderHistory } from '@/lib/ai/reader-history';

const chain = { select: () => chain, gte: () => chain, order: () => chain, limit: () => query() };
const row = (over: Record<string, unknown>) => ({ id: '1', agent_name: 'daily_brief', model_provider: 'groq', model_name: 'm', status: 'ok', created_at: '2026-12-01T00:00:00Z', latency: 900, ...over });

describe('AI usage history', () => {
  beforeEach(() => {
    query.mockReset();
    client.mockReturnValue({ from: () => chain });
  });

  it('reads app and worker rows from the database', async () => {
    query.mockResolvedValue({
      data: [row({ tokens_in: 10, tokens_out: 5, cost: 0.001 }), row({ agent_name: 'daily_read', status: 'fallback', worker_tokens_in: 7, worker_cost: 0.002 })],
      error: null,
    });
    const history = await loadRunHistory();
    expect(history.scope).toBe('database');
    const report = aggregateAiRuns(history.records);
    expect(report.runs).toBe(2);
    expect(report.status).toMatchObject({ ok: 1, error: 1 });
    expect(report.cost).toMatchObject({ inputTokens: 17, totalUsd: 0.003 });
  });

  it('says it could not look, rather than showing zero runs', async () => {
    query.mockResolvedValue({ data: null, error: { message: 'down' } });
    expect(await loadRunHistory()).toMatchObject({ scope: 'unavailable', records: [] });
  });

  it('falls back to this process when there is no database', async () => {
    client.mockReturnValue(null);
    expect((await loadRunHistory()).scope).toBe('process');
  });
});

describe('the reader’s history for chat', () => {
  it('is fetched only for a question about it', () => {
    expect(asksAboutHistory('What did you alert me to this week?')).toBe(true);
    expect(asksAboutHistory('Show my trades')).toBe(true);
    expect(asksAboutHistory('Why is NVDA scoring higher than AMD?')).toBe(false);
  });

  it('never reads a failed query as an empty one', () => {
    const text = formatReaderHistory(null, []);
    expect(text).toContain('could not be read');
    expect(text).toContain('none on record');
  });
});
