import { describe, expect, it } from 'vitest';
import { NOTIFICATION_TYPES } from '@/lib/notifications/types';
import { SENT_BY, doubtLine, lastTelegramFailure, readSentMessages, toMessages, type MessageReader } from '../centre';

const event = (id: string, extra: Partial<{ type: string; body: string; trigger_reason: string | null }> = {}) => ({
  id,
  type: 'daily_digest',
  title: `title ${id}`,
  body: 'body',
  trigger_reason: 'body',
  created_at: '2026-12-07T09:00:00Z',
  ...extra,
});
const delivery = (event_id: string, channel: string, status: string, error_message: string | null = null) => ({ event_id, channel, status, error_message });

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
        delivery('failed', 'slack', 'failed', 'slack webhook 404: no_service'),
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

  // The reasons as the senders store them (telegram.ts, slack.ts), with and without the recovery tag.
  it.each([
    ['telegram', 'telegram sendMessage timed out after 8000ms', 'unconfirmed', 'May not have arrived: Telegram did not answer in time'],
    ['telegram', '[unknown] telegram sendMessage timed out after 20000ms', 'unconfirmed', 'May not have arrived: Telegram did not answer in time'],
    ['telegram', 'telegram sendMessage 502: <html>Bad gateway</html>', 'unconfirmed', 'May not have arrived: Telegram gave no clear answer'],
    ['telegram', 'telegram sendMessage failed: fetch failed', 'unconfirmed', 'May not have arrived: Telegram gave no clear answer'],
    ['telegram', null, 'unconfirmed', 'No record that it arrived, and no reason was kept'],
    ['telegram', 'telegram sendMessage 403: Forbidden: bot was blocked by the user', 'failed', null],
    ['telegram', '[refused_retry] telegram sendMessage 429: Too Many Requests: retry after 30', 'failed', null],
    ['telegram', 'telegram: not sent, 4696 characters is over the limit of 4096', 'failed', null],
    ['slack', 'slack webhook timed out after 8000ms', 'unconfirmed', 'May not have arrived: Slack did not answer in time'],
    ['slack', 'slack webhook 404: no_service', 'failed', null],
  ])('%s with the reason "%s" is %s', (channel, reason, outcome, line) => {
    const [message] = toMessages([event('a')], [delivery('a', channel, 'failed', reason)], new Set());
    expect(message).toMatchObject({ outcome, channels: [channel] });
    expect(message!.doubt ? doubtLine(message!.doubt, channel === 'slack' ? 'Slack' : 'Telegram') : null).toBe(line);
    // The reason can hold a provider's own words: only the kind of doubt leaves the server.
    if (reason) expect(JSON.stringify(message)).not.toContain(reason);
    expect(lastTelegramFailure([message!])?.outcome).toBe(channel === 'telegram' ? outcome : undefined);
  });

  it('lets one doubt outweigh a refusal, and a delivery outweigh both', () => {
    const refused = delivery('a', 'telegram', 'failed', '[refused_retry] telegram sendMessage 429: retry after 30');
    const unfinished = delivery('a', 'telegram', 'retrying', '[unknown] second try started, outcome not recorded');
    expect(toMessages([event('a')], [refused, unfinished], new Set())[0]).toMatchObject({ outcome: 'unconfirmed', doubt: 'unclear' });
    expect(toMessages([event('a')], [refused, unfinished, delivery('a', 'slack', 'sent')], new Set())[0]).toMatchObject({ outcome: 'sent', channels: ['slack'] });
  });

  it('tells a level the reader set from another alert on a watched name, by its key', () => {
    const why = (dedupe_key: string | null) =>
      toMessages([{ ...event('a', { type: 'watchlist_price_move' }), dedupe_key }], [delivery('a', 'telegram', 'sent')], new Set())[0].why;
    expect(why('reader_level:AMD:above:150.00:2026-12-07')).toBe('rule - a price crossed a level you set');
    expect(why('watch_move:AMD:10')).toBe('rule - a price move on a name you watch');
    expect(why(null)).toBe('rule - a price move on a name you watch');
  });

  it('reads the second try of an alert, not the claim the sweep leaves beside it', () => {
    // The rows as dispatch.ts writes them: the first try, the claim, then the second try under its own key.
    const blocked = 'telegram sendMessage 403: Forbidden: bot was blocked by the user';
    const first = { ...delivery('a', 'telegram', 'failed', blocked), idempotency_key: 'a:telegram:chat1' };
    const claim = { ...delivery('a', 'telegram', 'retrying', 'retry claim - the sweep that wrote this row owns the retry attempt'), idempotency_key: 'a:telegram:claim:retry1' };
    const second = (reason: string) => ({ ...delivery('a', 'telegram', 'failed', reason), idempotency_key: 'a:telegram:chat1:retry1' });
    const read = (...rows: Parameters<typeof toMessages>[1]) => toMessages([event('a')], rows, new Set())[0];
    expect(read(first, claim, second(blocked))).toMatchObject({ outcome: 'failed', channels: ['telegram'] });
    expect(read(first, claim, second('telegram sendMessage timed out after 8000ms'))).toMatchObject({ outcome: 'unconfirmed', doubt: 'no_answer' });
    // Claimed, and no second try on record: it may have gone out.
    expect(read(first, claim)).toMatchObject({ outcome: 'unconfirmed', doubt: 'unclear' });
    // Another channel's second try settles nothing here.
    expect(read(first, claim, { ...second(blocked), channel: 'slack' })).toMatchObject({ outcome: 'unconfirmed', channels: ['telegram'] });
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
