import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({ createSupabaseServiceClient: () => null }));

import { recordRated, type LogClient } from '@/lib/messaging/log';

type Row = Record<string, unknown>;
let log: Row[];
let events: Row[];
let logInsertFails: boolean;

/** A tiny in-memory message_log + message_events, enough for find, insert and delete by column. */
function client(): LogClient {
  return {
    from(table: string) {
      const rows = table === 'message_log' ? log : events;
      const filters: Array<[string, unknown]> = [];
      let deleting = false;
      const match = () => rows.filter((row) => filters.every(([k, v]) => row[k] === v));
      const chain: Record<string, unknown> = {
        select: () => chain,
        delete: () => ((deleting = true), chain),
        eq: (key: string, value: unknown) => {
          filters.push([key, value]);
          return chain;
        },
        maybeSingle: async () => ({ data: match()[0] ?? null, error: null }),
        insert: async (row: Row) => {
          if (table === 'message_log' && logInsertFails) return { error: { code: '42703' } };
          rows.push(row);
          return { error: null };
        },
        then: (resolve: (value: unknown) => unknown) => {
          if (deleting) for (const row of match()) rows.splice(rows.indexOf(row), 1);
          return Promise.resolve({ data: null, error: null }).then(resolve);
        },
      };
      return chain;
    },
  };
}

beforeEach(() => {
  log = [];
  events = [];
  logInsertFails = false;
});

describe('a rating reaches the per-person message log (row 334)', () => {
  it('gives the rated message a log row keyed by its generation and records the thumb against it', async () => {
    await recordRated(client(), 'u1', 'telegram', 'gen-1', 'up');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ user_id: 'u1', channel: 'telegram', generation_id: 'gen-1' });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ message_id: log[0].id, user_id: 'u1', kind: 'rated', value: 'up' });
  });

  it('keeps one rating when the reader changes their mind, on the same log row', async () => {
    const c = client();
    await recordRated(c, 'u1', 'telegram', 'gen-1', 'up');
    await recordRated(c, 'u1', 'telegram', 'gen-1', 'down');
    expect(log).toHaveLength(1);
    expect(events.map((event) => event.value)).toEqual(['down']);
  });

  it('records nothing and does not throw when the column is not applied yet', async () => {
    logInsertFails = true;
    await expect(recordRated(client(), 'u1', 'telegram', 'gen-1', 'up')).resolves.toBeUndefined();
    expect(events).toHaveLength(0);
  });
});
