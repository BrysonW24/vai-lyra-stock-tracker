import { describe, expect, it } from 'vitest';
import { formatReport, record, recordRelevance, totals } from '../ledger';

function fakeRedis() {
  const hashes = new Map<string, Map<string, number>>();
  return async (command: (string | number)[]) => {
    const [name, key, field, value] = command.map(String);
    const hash = hashes.get(key!) ?? new Map<string, number>();
    hashes.set(key!, hash);
    if (name === 'HINCRBY') hash.set(field!, (hash.get(field!) ?? 0) + Number(value));
    if (name === 'HGETALL') return [...hash.entries()].flatMap(([f, v]) => [f, String(v)]);
    return 1;
  };
}

describe('the messaging ledger', () => {
  const now = Date.parse('2026-12-07T05:00:00Z');

  it('adds up days and reports them in words', async () => {
    const redis = fakeRedis();
    const event = { type: 'briefing', channel: 'telegram' } as const;
    await record({ ...event, metric: 'accepted' }, 3, redis, now);
    await record({ ...event, metric: 'accepted' }, 2, redis, now - 86_400_000);
    await record({ ...event, metric: 'accepted' }, 50, redis, now - 30 * 86_400_000);
    await recordRelevance(event, 0.5, redis, now);
    await recordRelevance(event, null, redis, now);
    const report = formatReport(await totals(7, redis, now), 7);
    expect(report).toContain('briefing by telegram, written by code: accepted 5, relevance 50%');
  });

  it('keeps what each writer got apart, and cleans the label', async () => {
    const redis = fakeRedis();
    await record({ type: 'briefing', channel: 'telegram', metric: 'rated_up', writer: 'Gemma-4|e4b/v2' }, 1, redis, now);
    await record({ type: 'briefing', channel: 'telegram', metric: 'rated_down', writer: 'qwen3/v2' }, 1, redis, now);
    const report = formatReport(await totals(1, redis, now), 1);
    expect(report).toContain('written by gemma-4e4b/v2: rated up 1');
    expect(report).toContain('written by qwen3/v2: rated down 1');
  });

  it('never stops a message when the store is down', async () => {
    const down = async () => {
      throw new Error('down');
    };
    await expect(record({ type: 'alert', channel: 'email', metric: 'failed' }, 1, down)).resolves.toBe(false);
  });
});
