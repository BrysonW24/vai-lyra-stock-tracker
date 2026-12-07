/**
 * Account messages read the reader's context card. Behaviour, not source: if dispatch stops calling
 * the helper, the stored and sent body loses the line and these go red.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardMessageLines } from '@/lib/ai/card-lines';
import { dispatchNotificationEvent } from '../dispatch';
import { baseTables, fakeSupabase } from './fake-supabase';

vi.mock('@/lib/ai/card-lines', () => ({ cardMessageLines: vi.fn() }));
const lines = vi.mocked(cardMessageLines);

const input = (over: Partial<Parameters<typeof dispatchNotificationEvent>[1]> = {}): Parameters<typeof dispatchNotificationEvent>[1] => ({
  userId: 'u1',
  type: 'signal_alert',
  title: 'NVDA signal',
  body: 'NVDA entered the reset band.',
  symbol: 'NVDA',
  relevanceScore: 90,
  ...over,
});

async function stored(over: Partial<Parameters<typeof dispatchNotificationEvent>[1]> = {}) {
  const tables = baseTables();
  await dispatchNotificationEvent(fakeSupabase(tables) as never, input(over));
  return String(tables.notification_events.at(-1)!.body);
}

describe('card lines under account messages', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('ok')));
    vi.stubEnv('CARD_LINES_ENABLED', '1');
    lines.mockReset();
    lines.mockResolvedValue(['NVDA is in your book, 12% of it.']);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('switched off, sends exactly the text it was given and never reads the card', async () => {
    for (const value of ['', '0', 'true', ' 1 ', '1\n']) {
      vi.stubEnv('CARD_LINES_ENABLED', value);
      expect(await stored()).toBe(input().body);
      expect(await stored({ type: 'daily_digest', symbol: undefined, body: 'Your day.\n' })).toBe('Your day.\n');
    }
    expect(lines).not.toHaveBeenCalled();
  });

  it('adds the line under a message about a name', async () => {
    expect(await stored()).toBe('NVDA entered the reset band.\n\nNVDA is in your book, 12% of it.');
    expect(lines).toHaveBeenCalledWith(expect.anything(), 'u1', 'NVDA');
  });

  it('asks about the whole book under a scheduled summary', async () => {
    lines.mockResolvedValue(['In your book, at or below your stop: AMD.']);
    expect(await stored({ type: 'daily_digest', symbol: undefined, body: 'Your day.' })).toContain('at or below your stop: AMD');
    expect(lines).toHaveBeenCalledWith(expect.anything(), 'u1', undefined);
  });

  it('leaves a level the reader set, and other messages, as they were', async () => {
    expect(await stored({ dedupeKey: 'reader_level:NVDA:below:120.00:2026-12-07' })).toBe('NVDA entered the reset band.');
    expect(await stored({ type: 'portfolio_risk', symbol: undefined, body: 'Risk.' })).toBe('Risk.');
    expect(lines).not.toHaveBeenCalled();
  });

  it('changes nothing when there is nothing to say', async () => {
    lines.mockResolvedValue([]);
    expect(await stored()).toBe('NVDA entered the reset band.');
  });
});
