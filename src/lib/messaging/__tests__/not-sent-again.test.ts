import { describe, expect, it } from 'vitest';
import { toMessages, type DeliveryRow } from '../centre';

const SENT = '2026-12-23T20:00:00.000Z';
const soon = Date.parse(SENT) + 60 * 60 * 1000;
const nextDay = Date.parse(SENT) + 25 * 60 * 60 * 1000;
const event = { id: 'e', type: 'market_read', title: 'Morning guide', body: 'The read.', trigger_reason: null, created_at: SENT };
const row = (status: string, error_message: string | null = null, channel = 'telegram', created_at = SENT): DeliveryRow => ({ event_id: 'e', channel, status, error_message, created_at });
const read = (rows: DeliveryRow[], now = soon) => toMessages([event], rows, new Set(), now)[0];

describe('"It was not sent again."', () => {
  it('is said when no other try can follow', () => {
    expect(read([row('failed', '[unknown] timed out')]).notSentAgain).toBe(true);
    expect(read([row('failed', '[refused_final] no')]).notSentAgain).toBe(true);
    // Before the day is out the sweep may still try these once.
    expect(read([row('failed', '[refused_retry] later')]).notSentAgain).toBeUndefined();
    expect(read([row('failed', 'telegram sendMessage 403: blocked')]).notSentAgain).toBeUndefined();
    expect(read([row('failed', 'telegram sendMessage 403: blocked')], nextDay).notSentAgain).toBe(true);
  });

  it('waits a day from the send, not from the message, when quiet hours held it', () => {
    const morning = new Date(Date.parse(SENT) + 10 * 60 * 60 * 1000).toISOString();
    const held = [row('failed', '[refused_retry] later', 'telegram', morning)];
    expect(read(held, nextDay).notSentAgain).toBeUndefined();
    expect(read(held, nextDay + 10 * 60 * 60 * 1000).notSentAgain).toBe(true);
  });

  it('is never said of a message that was tried twice, or that arrived', () => {
    const twice = [row('failed', 'telegram sendMessage 429'), row('retrying', 'retry claim'), row('failed', 'telegram sendMessage 429')];
    expect(read(twice, nextDay).notSentAgain).toBeUndefined();
    expect(read([row('failed', '[unknown] timed out'), row('sent')], nextDay).notSentAgain).toBeUndefined();
  });
});
