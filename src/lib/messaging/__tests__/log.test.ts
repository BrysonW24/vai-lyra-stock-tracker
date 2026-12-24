import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({ createSupabaseServiceClient: () => null }));

import { logSend, readMessageLog, recordMuted, recordStopped, type LogClient } from '@/lib/messaging/log';

type Row = Record<string, unknown>;
let written: { table: string; row: Row }[];
let missing: boolean;

function client(event: Row | null = { type: 'portfolio_price_move', symbol: 'NVDA' }, tables: Record<string, Row[]> = {}): LogClient {
  return {
    from(table: string) {
      const absent = missing && table.startsWith('message_');
      const result = () => (absent ? { data: null, error: { code: 'PGRST205' } } : { data: tables[table] ?? [], error: null });
      const chain: Record<string, unknown> = {
        insert: async (row: Row) => {
          if (!absent) written.push({ table, row });
          return { error: absent ? { code: 'PGRST205' } : null };
        },
        maybeSingle: async () => ({ data: event, error: null }),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve),
      };
      for (const method of ['select', 'eq', 'in', 'order', 'limit']) chain[method] = () => chain;
      return chain;
    },
  };
}

const sent = { eventId: 'e1', userId: 'u1', channel: 'telegram', status: 'sent' };

beforeEach(() => {
  written = [];
  missing = false;
});

describe('message log', () => {
  it('records who, what kind, which rule and why - never the message', async () => {
    await logSend(client(), sent);
    const [log, event] = written;
    expect(log).toMatchObject({
      table: 'message_log',
      row: { user_id: 'u1', type: 'portfolio_price_move', channel: 'telegram', cause: 'rule:portfolio_price_move', reason: 'a price move in a name you hold (NVDA)', source_id: 'e1' },
    });
    expect(Object.keys(log!.row)).not.toContain('body');
    expect(event).toMatchObject({ table: 'message_events', row: { message_id: log!.row.id, kind: 'delivered' } });
  });

  it('names no ticker for a scheduled message', async () => {
    await logSend(client({ type: 'ai_briefing', symbol: 'NVDA' }), sent);
    expect(written[0]!.row).toMatchObject({ cause: 'schedule:ai_briefing', reason: 'the evening AI briefing' });
  });

  it('logs only what a service accepted', async () => {
    for (const status of ['failed', 'suppressed', 'held', 'demo_logged']) await logSend(client(), { ...sent, status });
    expect(written).toEqual([]);
  });

  it('does nothing, without throwing, while the tables are not applied or the database breaks', async () => {
    missing = true;
    await expect(logSend(client(), sent)).resolves.toBeUndefined();
    await expect(
      logSend({ from: () => { throw new Error('down'); } }, sent),
    ).resolves.toBeUndefined();
    expect(written).toEqual([]);
    expect(await readMessageLog(client(), 'u1')).toEqual({ status: 'not_applied' });
  });

  it('reads a log with what happened next', async () => {
    const read = await readMessageLog(
      client(null, {
        message_log: [{ id: 'm1', sent_at: '2026-12-07T09:00:00Z', type: 'daily_digest', channel: 'telegram', cause: 'schedule:daily_digest', reason: 'your daily summary', source_id: 'e1' }],
        message_events: [{ message_id: 'm1', kind: 'rated', value: 'up', at: '2026-12-07T09:05:00Z' }],
      }),
      'u1',
    );
    expect(read).toMatchObject({ status: 'ok', messages: [{ id: 'm1', sourceId: 'e1', notDelivered: null, events: [{ kind: 'rated', value: 'up' }] }] });
  });

  it('reads a send that did not go as that, with its kind, under the message\'s own type', async () => {
    const row = (id: string) => ({ id, sent_at: '2026-12-21T21:00:00Z', type: 'daily_read_not_delivered', channel: 'telegram', cause: 'schedule:daily_read_not_delivered', reason: 'the evening read of the US session may not have arrived', source_id: null });
    const read = await readMessageLog(
      client(null, {
        message_log: [row('m1'), row('m2'), row('m3'), { ...row('m4'), type: 'daily_read', cause: 'schedule:daily_read' }],
        message_events: [
          { message_id: 'm1', kind: 'not_delivered', value: 'refused_final', at: '2026-12-21T21:00:01Z' },
          { message_id: 'm2', kind: 'not_delivered', value: 'something else', at: '2026-12-21T21:00:01Z' },
          // m3 has no event: the database had not had migration 126 applied when it was written.
          { message_id: 'm4', kind: 'delivered', value: null, at: '2026-12-21T21:00:01Z' },
        ],
      }),
      'u1',
    );
    expect(read.status === 'ok' && read.messages.map((m) => [m.type, m.notDelivered])).toEqual([
      ['daily_read', 'refused_final'],
      ['daily_read', 'unknown'],
      ['daily_read', 'unknown'],
      ['daily_read', null],
    ]);
  });

  it('records a STOP and a mute against the latest message that arrived, never one that did not go', async () => {
    const tables = {
      message_log: [
        { id: 'failed', type: 'daily_read_not_delivered' },
        { id: 'arrived', type: 'daily_read' },
      ],
    };
    const newest = tables.message_log[0]!;
    await recordStopped(client(newest, tables), 'u1', 'telegram');
    await recordMuted(client(newest, tables), 'u1', 'telegram', 'NVDA');
    expect(written.map((w) => [w.table, w.row.message_id, w.row.kind])).toEqual([
      ['message_events', 'arrived', 'stopped'],
      ['message_events', 'arrived', 'muted'],
    ]);
    written = [];
    await recordStopped(client(newest, { message_log: [newest] }), 'u1', 'telegram');
    expect(written).toEqual([]);
  });
});
