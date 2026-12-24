import { describe, expect, it } from 'vitest';
import { NOTIFICATION_TYPES } from '@/lib/notifications/types';
import { SENT_BY, readSentMessages, toMessages, type MessageReader } from '../centre';

const event = (id: string, extra: Partial<{ type: string; body: string; trigger_reason: string | null }> = {}) => ({
  id,
  type: 'daily_digest',
  title: `title ${id}`,
  body: 'body',
  trigger_reason: 'body',
  created_at: '2026-12-07T09:00:00Z',
  ...extra,
});
const delivery = (event_id: string, channel: string, status: string) => ({ event_id, channel, status });

describe('message centre', () => {
  it('has a line for every message type', () => {
    expect(NOTIFICATION_TYPES.filter((type) => !SENT_BY[type])).toEqual([]);
  });

  it('lists what was sent, is waiting or failed, and leaves out what the router dropped', () => {
    const messages = toMessages(
      [event('sent', { trigger_reason: 'closed below the level you set' }), event('held'), event('failed'), event('dropped'), event('nothing')],
      [
        delivery('sent', 'telegram', 'failed'),
        delivery('sent', 'telegram', 'sent'),
        delivery('held', 'held', 'held'),
        delivery('failed', 'slack', 'failed'),
        delivery('dropped', 'router', 'suppressed'),
      ],
      new Set(['sent']),
    );
    expect(messages.map((m) => [m.id, m.outcome, m.channels])).toEqual([
      ['sent', 'sent', ['telegram']],
      ['held', 'waiting', []],
      ['failed', 'failed', ['slack']],
    ]);
    expect(messages[0]).toMatchObject({ why: 'schedule - your daily summary', detail: 'closed below the level you set', opened: true });
    expect(messages[1].detail).toBeNull();
  });

  it('tells a level the reader set from another alert on a watched name, by its key', () => {
    const why = (dedupe_key: string | null) =>
      toMessages([{ ...event('a', { type: 'watchlist_price_move' }), dedupe_key }], [delivery('a', 'telegram', 'sent')], new Set())[0].why;
    expect(why('reader_level:AMD:above:150.00:2026-12-07')).toBe('rule - a price crossed a level you set');
    expect(why('watch_move:AMD:10')).toBe('rule - a price move on a name you watch');
    expect(why(null)).toBe('rule - a price move on a name you watch');
  });

  const reader = (tables: Record<string, { data?: unknown[]; error?: { code: string } }>): MessageReader => ({
    from: (table) => {
      const query: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'order', 'limit', 'in']) query[method] = () => query;
      query.then = (resolve: (value: unknown) => unknown) => resolve({ data: null, error: null, ...tables[table] });
      return query;
    },
  });

  it('keeps a failed read apart from no record', async () => {
    expect(await readSentMessages(reader({ notification_events: { error: { code: 'PGRST205' } } }), 'u1')).toEqual({ status: 'ok', messages: [] });
    expect(await readSentMessages(reader({ notification_events: { error: { code: '500' } } }), 'u1')).toEqual({ status: 'unavailable' });
    expect(
      await readSentMessages(reader({ notification_events: { data: [event('a')] }, notification_deliveries: { error: { code: '500' } } }), 'u1'),
    ).toEqual({ status: 'unavailable' });
  });
});
