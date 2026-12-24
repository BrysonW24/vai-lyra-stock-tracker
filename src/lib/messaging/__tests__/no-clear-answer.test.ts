import { describe, expect, it } from 'vitest';
import { lastTelegramFailure, toMessages, type DeliveryRow } from '../centre';

const SENT = '2026-12-23T20:00:00.000Z';
const soon = Date.parse(SENT) + 60 * 60 * 1000;
const nextDay = Date.parse(SENT) + 25 * 60 * 60 * 1000;
const event = { id: 'e', type: 'market_read', title: 'Morning guide', body: 'The read.', trigger_reason: null, created_at: SENT };
const row = (status: string, error_message: string | null = null, channel = 'telegram'): DeliveryRow => ({ event_id: 'e', channel, status, error_message });
const read = (rows: DeliveryRow[], now = soon) => toMessages([event], rows, new Set(), now)[0];

describe('a send with no clear answer', () => {
  it('is kept apart from a refusal', () => {
    expect(read([row('failed', '[unknown] telegram sendMessage timed out after 20000ms')])).toMatchObject({ outcome: 'unsure', channels: ['telegram'] });
    expect(read([row('failed', '[refused_final] telegram sendMessage 403: blocked')])).toMatchObject({ outcome: 'failed', channels: ['telegram'] });
    expect(read([row('failed', '[refused_retry] telegram sendMessage 429: slow down')])).toMatchObject({ outcome: 'failed', channels: ['telegram'] });
  });

  it('is read from Telegram rows written before the kinds, and never guessed for another channel', () => {
    expect(read([row('failed', 'telegram sendMessage timed out after 10000ms')]).outcome).toBe('unsure');
    expect(read([row('failed', 'telegram sendMessage 403: blocked')]).outcome).toBe('failed');
    expect(read([row('failed', 'slack webhook timed out after 10000ms', 'slack')]).outcome).toBe('failed');
    expect(read([row('failed', '[unknown] slack webhook timed out after 10000ms', 'slack')]).outcome).toBe('unsure');
  });

  it('is not a failure once the message arrived', () => {
    expect(read([row('failed', '[unknown] timed out'), row('sent')])).toMatchObject({ outcome: 'sent', channels: ['telegram'] });
  });

  it('says both when one channel refused it and another gave no answer', () => {
    expect(read([row('failed', '[refused_final] no'), row('failed', '[unknown] timed out', 'slack')])).toMatchObject({ outcome: 'failed', channels: ['telegram'], alsoUnsure: ['slack'] });
  });

  it('never hands a provider\'s words to the screen', () => {
    expect(JSON.stringify(read([row('failed', '[refused_final] telegram sendMessage 403: bot was blocked')]))).not.toMatch(/sendMessage|blocked|refused/);
  });

  it('is not the refusal that the Telegram page warns about', () => {
    expect(lastTelegramFailure([read([row('failed', '[unknown] timed out')])])).toBeNull();
  });
});

describe('"It was not sent again."', () => {
  it('is said when no other try can follow', () => {
    expect(read([row('failed', '[unknown] timed out')]).notSentAgain).toBe(true);
    expect(read([row('failed', '[refused_final] no')]).notSentAgain).toBe(true);
    // Before the day is out the sweep may still try these once.
    expect(read([row('failed', '[refused_retry] later')]).notSentAgain).toBeUndefined();
    expect(read([row('failed', 'telegram sendMessage 403: blocked')]).notSentAgain).toBeUndefined();
    expect(read([row('failed', 'telegram sendMessage 403: blocked')], nextDay).notSentAgain).toBe(true);
  });

  it('is never said of a message that was tried twice, or that arrived', () => {
    const twice = [row('failed', 'telegram sendMessage 429'), row('retrying', 'retry claim'), row('failed', 'telegram sendMessage 429')];
    expect(read(twice, nextDay).notSentAgain).toBeUndefined();
    expect(read([row('failed', '[unknown] timed out'), row('sent')], nextDay).notSentAgain).toBeUndefined();
  });
});
