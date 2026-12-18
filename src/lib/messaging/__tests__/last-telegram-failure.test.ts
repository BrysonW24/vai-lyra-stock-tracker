import { describe, expect, it } from 'vitest';
import { lastTelegramFailure, type SentMessage } from '../centre';

const row = (id: string, outcome: SentMessage['outcome'], channels: string[]): SentMessage => ({
  id, at: '2026-12-17T07:00:00.000Z', title: id, body: '', why: '', detail: null, outcome, channels, opened: false,
});

describe('lastTelegramFailure', () => {
  it('is the newest Telegram message only when Telegram refused it', () => {
    expect(lastTelegramFailure([row('a', 'failed', ['telegram']), row('b', 'sent', ['telegram'])])?.id).toBe('a');
    expect(lastTelegramFailure([row('a', 'sent', ['telegram']), row('b', 'failed', ['telegram'])])).toBeNull();
  });

  it('looks past messages that never went to Telegram', () => {
    expect(lastTelegramFailure([row('a', 'sent', ['push']), row('b', 'failed', ['telegram'])])?.id).toBe('b');
    expect(lastTelegramFailure([row('a', 'failed', ['slack'])])).toBeNull();
    expect(lastTelegramFailure([])).toBeNull();
  });
});
