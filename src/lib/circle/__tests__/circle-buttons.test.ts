import { describe, expect, it } from 'vitest';
import type { DeliveryRecord } from '@/lib/notifications/types';
import type { SendTelegramOptions } from '@/lib/notifications/telegram';
import { handleCircleMessage, handleCircleTap, type CircleIo } from '../handle';
import { CircleStore } from '../store';
import { rateKeyboard } from '../ui';
import { fakeRedis } from './fake-redis';

const READ = 'm20261118';

function setup() {
  const store = new CircleStore(fakeRedis().redis);
  const sent: Array<{ text: string; options?: SendTelegramOptions }> = [];
  const counts: string[] = [];
  const menus: Array<[string, string | null]> = [];
  const io: CircleIo = {
    store,
    send: async (_chat, text, _key, options) => {
      sent.push({ text, options });
      return { status: 'sent' } as DeliveryRecord;
    },
    answerTap: async () => ({ ok: true }),
    editMarkup: async () => ({ ok: true }),
    typing: async () => ({ ok: true }),
    later: () => undefined,
    config: { inviteCode: 'invite-code-123456', ownerCode: 'owner-code-1234567', maxMembers: 4, botUsername: 'b', groupChatId: null },
    count: async (readId, metric) => counts.push(`${readId}:${metric}`),
    setMenu: async (chatId, menu) => menus.push([chatId, menu]),
  };
  const tap = (data: string, id: string) => handleCircleTap({ id, fromId: '1', chatId: '1', messageId: 5, data }, io);
  const say = (text: string, updateId: number) => handleCircleMessage({ updateId, chatId: '1', chatType: 'private', fromId: '1', firstName: 'Sam', text, replyTo: null, repliesToBot: false }, io);
  return { store, sent, counts, menus, tap, say };
}

describe('the buttons under a scheduled read', () => {
  it('are 👍, Why?, Mute a name, Less like this and Open in Lyra', () => {
    const labels = rateKeyboard(READ, 'https://lyra.example/updates').inline_keyboard.flat().map((button) => button.text);
    expect(labels).toEqual(['👍 Useful', 'Why?', 'Mute a name', 'Less like this', 'Open in Lyra']);
    expect(rateKeyboard(READ).inline_keyboard.flat()).toHaveLength(4);
  });

  it('explain from the record, mute one name, and count each tap', async () => {
    const h = setup();
    await h.say('/start cinvite-code-123456', 1);
    expect(h.menus).toEqual([['1', 'member']]);
    await h.say('/hold NVDA AMD', 2);
    await h.tap(`cl:w:${READ}`, 'a');
    expect(h.sent.at(-1)!.text).toContain('NVDA, AMD');
    await h.tap(`cl:m:${READ}`, 'b');
    expect(JSON.stringify(h.sent.at(-1)!.options)).toContain(`cl:x:${READ}:NVDA`);
    await h.tap(`cl:x:${READ}:NVDA`, 'c');
    expect((await h.store.getMember('1'))!.muted).toEqual(['NVDA']);
    expect((await h.store.getMember('1'))!.holdings).toEqual(['NVDA', 'AMD']);
    await h.tap(`cl:r:${READ}:d`, 'd');
    expect(h.counts).toEqual([`${READ}:asked_why`, `${READ}:muted_name`, `${READ}:rated_down`]);
    await h.say('/hold NVDA', 3);
    expect((await h.store.getMember('1'))!.muted).toEqual([]);
    await h.say('/leave', 4);
    expect(h.menus.at(-1)).toEqual(['1', null]);
  });
});
