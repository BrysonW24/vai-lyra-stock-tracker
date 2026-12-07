import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SendTelegramOptions } from '@/lib/notifications/telegram';
import type { DeliveryRecord } from '@/lib/notifications/types';
import { buildWorldSnapshot } from '@/lib/world/compute';
import { checkInDue } from '@/lib/preferences/check-in';
import { readNamesReply } from '../commands';
import type { ConverseDeps } from '../converse';
import { handleCircleMessage, handleCircleTap, type CircleIo } from '../handle';
import { CircleStore } from '../store';
import { fakeRedis } from './fake-redis';

const NOW = new Date('2026-12-07T01:00:00Z');

const QUIET: ConverseDeps = {
  snapshot: async () => buildWorldSnapshot(new Map(), NOW.getTime()),
  latestRead: async () => null,
  holdings: async (symbols) => symbols.map(() => null),
  engine: async () => null,
  headlines: async () => [],
  ipos: async () => [],
  poolReady: () => true,
  chargeCaps: async () => ({ ok: true }),
  complete: async () => ({ ok: true, text: 'Fine.', model: 'm' }),
};

function harness(deps?: Partial<ConverseDeps>) {
  const store = new CircleStore(fakeRedis().redis);
  const sent: Array<{ text: string; options?: SendTelegramOptions }> = [];
  const taps: Array<string | undefined> = [];
  const later: Array<() => Promise<void>> = [];
  let clock = NOW;
  let id = 0;
  const io: CircleIo = {
    store,
    send: async (_chatId, text, _key, options) => {
      sent.push({ text, options });
      return { status: 'sent' } as DeliveryRecord;
    },
    answerTap: async (_id, text) => {
      taps.push(text);
      return { ok: true };
    },
    editMarkup: async () => ({ ok: true }),
    typing: async () => ({ ok: true }),
    later: (work) => {
      later.push(work);
    },
    config: { inviteCode: 'invite-code-123456', ownerCode: 'owner-code-1234567', maxMembers: 4, botUsername: 'lyra_test_bot', groupChatId: null },
    now: () => clock,
    ...(deps ? { converseDeps: { ...QUIET, ...deps } as ConverseDeps } : {}),
  };
  const say = async (text: string) => {
    id += 1;
    await handleCircleMessage({ updateId: id, chatId: '1001', chatType: 'private', fromId: '1001', firstName: 'Sam', text, replyTo: null, repliesToBot: false }, io);
  };
  const tap = async (data: string) => {
    id += 1;
    await handleCircleTap({ id: `t${id}`, fromId: '1001', chatId: '1001', messageId: 1, data }, io);
  };
  const toNames = async () => {
    await say('/start cinvite-code-123456');
    await tap('cl:td');
    await tap('cl:cd');
  };
  const last = () => sent[sent.length - 1].text;
  const buttons = () => JSON.stringify(sent[sent.length - 1].options?.replyMarkup ?? {});
  const me = async () => (await store.getMember('1001'))!;
  const wait = (hours: number) => {
    clock = new Date(clock.getTime() + hours * 3_600_000);
  };
  return { store, sent, taps, later, say, tap, toNames, last, buttons, me, wait };
}

describe('sign-up inside the chat', () => {
  it('asks names, then reads, shows what it understood, and says plainly when no read has gone out', async () => {
    const h = harness();
    await h.toNames();
    expect(h.last()).toContain('Which names do you hold?');
    expect(h.buttons()).toContain('cl:sn');

    await h.say('nvda, cba.ax 005930.KS');
    expect((await h.me()).holdings).toEqual(['NVDA', 'CBA.AX', '005930.KS']);
    expect(h.last()).toContain('Which reads do you want?');
    expect(h.later).toHaveLength(0); // read by code: no model was asked

    await h.tap('cl:sr:e');
    expect((await h.me()).reads).toEqual({ morning: false, evening: true });
    expect(h.last()).toContain('Your names: NVDA, CBA.AX, 005930.KS');
    expect(h.last()).toContain('Reads: evening only');
    expect(h.buttons()).toContain('Looks right');

    await h.tap('cl:ok');
    expect(h.last()).toContain('No read has gone out yet');
    expect((await h.me()).setup).toBeNull();
  });

  it('ends with the latest published read and its date', async () => {
    const h = harness();
    await h.store.saveLastRead({ readId: 'e20261206', kind: 'evening', date: '2026-12-06', heading: 'Evening read', note: null, writer: null, pulse: 'Asia closed lower.', regions: [], notable: '', ipos: '', news: '', footer: '', missing: [] });
    await h.toNames();
    await h.tap('cl:sn');
    await h.tap('cl:sr:b');
    await h.tap('cl:ok');
    expect(h.sent[h.sent.length - 2].text).toContain('from Sunday 6 December');
    expect(h.last()).toContain('Asia closed lower.');
  });

  it('answers a question asked half way, and still takes the names afterwards', async () => {
    const h = harness();
    await h.toNames();
    await h.say('why is korea down?');
    expect(h.later).toHaveLength(1);
    expect((await h.me()).holdings).toEqual([]);
    await h.say('NVDA');
    expect((await h.me()).holdings).toEqual(['NVDA']);
  });

  it('stops reading a bare list as names a day later, and Change goes back to the top', async () => {
    const h = harness();
    await h.toNames();
    h.wait(25);
    await h.say('NVDA');
    expect((await h.me()).holdings).toEqual([]);

    await h.tap('cl:sn');
    await h.tap('cl:sr:b');
    await h.tap('cl:ch');
    expect(h.last()).toContain('What do you follow?');
    await h.tap('cl:td');
    await h.tap('cl:cd');
    expect(h.last()).toContain('Which names do you hold?');
  });

  it('STOP works at the names step', async () => {
    const h = harness();
    await h.toNames();
    await h.say('STOP');
    await h.say('NVDA');
    expect((await h.store.getMember('1001'))?.holdings ?? []).toEqual([]);
  });

  it('leaves /sizes for a signed-up member as it was, and old setup buttons change nothing', async () => {
    const h = harness();
    await h.toNames();
    await h.tap('cl:sn');
    await h.tap('cl:sr:b');
    await h.tap('cl:ok');
    await h.say('/sizes');
    await h.tap('cl:cd');
    expect(h.last()).toContain('Saved:');
    await h.tap('cl:sr:m');
    expect((await h.me()).reads).toEqual({ morning: true, evening: true });
    expect(h.taps[h.taps.length - 1]).toContain('Sign-up is done');
  });

  it('saves only a ticker Lyra can be sure of', () => {
    expect(readNamesReply('$nvda cba.ax')).toEqual({ kind: 'names', symbols: ['NVDA', 'CBA.AX'] });
    expect(readNamesReply('100 NVDA and 20 shares WXYZ')).toEqual({ kind: 'names', symbols: ['NVDA', 'WXYZ'] });
    expect(readNamesReply('nvda, 005930.KS')).toEqual({ kind: 'names', symbols: ['NVDA', '005930.KS'] });
    for (const word of ['later', 'maybe', 'cheers', 'Cheers!', 'not now', 'thanks', 'idk', 'sounds good']) expect(readNamesReply(word)).toEqual({ kind: 'skip' });
    expect(readNamesReply('brilliant')).toEqual({ kind: 'unknown', words: ['brilliant'] });
    expect(readNamesReply('nvda wxyz')).toEqual({ kind: 'unknown', words: ['wxyz'] });
    expect(readNamesReply('i hold nvda')).toEqual({ kind: 'names', symbols: ['NVDA'] });
    for (const question of ['how is nvda', 'NVDA?', 'tell me about chips']) expect(readNamesReply(question)).toBeNull();
  });

  it.each(['later', 'maybe', 'cheers'])('moves on from "%s" without saving it', async (word) => {
    const h = harness();
    await h.toNames();
    await h.say(word);
    expect((await h.me()).holdings).toEqual([]);
    expect(h.last()).toContain('Which reads do you want?');
  });

  it('asks back about a word it does not know, saving nothing, and still takes the names', async () => {
    const h = harness();
    await h.toNames();
    await h.say('brilliant');
    expect((await h.me()).holdings).toEqual([]);
    expect(h.last()).toContain('I did not recognise brilliant, so nothing is saved.');
    await h.say('NVDA');
    expect((await h.me()).holdings).toEqual(['NVDA']);
  });
});

describe('noticing, through the chat', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('records and sends nothing while switched off', async () => {
    vi.stubEnv('NOTICED_INTERESTS_ENABLED', '');
    const h = harness({ complete: async () => ({ ok: true, text: 'It fell with chips.', model: 'm' }) });
    await h.say('/start cinvite-code-123456');
    for (let i = 0; i < 3; i += 1) {
      await h.say('why is $AMD down?');
      while (h.later.length) await h.later.shift()!();
    }
    expect(h.sent.map((message) => message.text).join()).not.toContain('Add it to your names?');
    expect(await h.me()).toMatchObject({ asked: [], noticed: [] });
    await h.say('/me');
    expect(h.last()).not.toContain('Noticed');
    expect(h.buttons()).not.toContain('cl:lo');
  });

  it('offers after the third question about a ticker, adds it on yes, and /me can switch it off', async () => {
    vi.stubEnv('NOTICED_INTERESTS_ENABLED', '1');
    const h = harness({ complete: async () => ({ ok: true, text: 'It fell with chips.', model: 'm' }) });
    await h.say('/start cinvite-code-123456');
    for (let i = 0; i < 3; i += 1) {
      await h.say('why is $AMD down?');
      while (h.later.length) await h.later.shift()!();
    }
    expect(h.last()).toContain('Add it to your names?');
    await h.tap('cl:ly:AMD');
    expect((await h.me()).holdings).toEqual(['AMD']);
    await h.say('/me');
    expect(h.buttons()).toContain('cl:lo');
    await h.tap('cl:lo');
    expect(await h.me()).toMatchObject({ learning: false, asked: [], noticed: [] });
  });
});


describe('the check-in, through the chat', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('asks and records nothing while switched off', async () => {
    vi.stubEnv('CHECK_IN_ENABLED', '');
    const h = harness();
    await h.say('/start cinvite-code-123456');
    await h.say('/checkin');
    expect(h.last()).toBe('The check-in is not switched on yet.');
    expect((await h.me()).checkIn).toBeNull();
  });

  it('opens with /checkin, keeps ticks, and says direct calls are not offered', async () => {
    vi.stubEnv('CHECK_IN_ENABLED', '1');
    const h = harness();
    await h.say('/start cinvite-code-123456');
    await h.say('/checkin');
    expect(h.last()).toContain('never what to buy or sell');
    await h.tap('cl:k:look');
    await h.tap('cl:k:calls');
    expect(h.taps[h.taps.length - 1]).toContain('not offered yet');
    expect((await h.me()).checkIn?.ticks).toEqual(['look', 'calls']);
    await h.tap('cl:kd');
    expect(h.last()).toContain('/feedback');
  });

  it('is due after a week, once', () => {
    const since = new Date(NOW.getTime() - 8 * 86_400_000).toISOString();
    expect(checkInDue({ asked: false, since }, NOW.getTime())).toBe(true);
    expect(checkInDue({ asked: true, since }, NOW.getTime())).toBe(false);
    expect(checkInDue({ asked: false, since: NOW.toISOString() }, NOW.getTime())).toBe(false);
  });
});
