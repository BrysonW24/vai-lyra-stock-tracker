/**
 * The webhook's feedback paths (v0.137.0): a tap on 👍 / 👎 or a reason is recorded against the
 * generation its data names and the buttons move on; a reply to a Lyra message is kept as a note;
 * a command - a replied STOP above all - is never swallowed as feedback.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, type Answer, type Call } from '@/lib/__tests__/fake-supabase';
import { notedKeyboard, reasonKeyboard, voteKeyboard } from '@/lib/feedback/telegram-feedback';

const hoisted = vi.hoisted(() => ({
  answer: (_call: unknown) => ({ data: null }) as unknown,
  calls: [] as unknown[],
  toasts: [] as Array<[string, string | undefined]>,
  edits: [] as Array<[string, number, unknown]>,
  sent: [] as Array<[string, string]>,
  unlinks: [] as string[],
  hadLink: false,
}));

vi.mock('@/lib/people/link', () => ({
  linkIdentity: async () => {},
  forgetChatPerson: async () => {},
  unlinkChat: async (chatId: string) => {
    hoisted.unlinks.push(chatId);
    return hoisted.hadLink;
  },
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServiceClient: () => {
    const db = fakeSupabase((call) => hoisted.answer(call) as Answer);
    hoisted.calls = db.calls;
    return db.client;
  },
  getSessionUser: async () => null,
}));

vi.mock('@/lib/notifications/telegram', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notifications/telegram')>()),
  answerCallbackQuery: async (id: string, text?: string) => {
    hoisted.toasts.push([id, text]);
    return { ok: true };
  },
  editMessageReplyMarkup: async (chatId: string, messageId: number, markup: unknown) => {
    hoisted.edits.push([chatId, messageId, markup]);
    return { ok: true };
  },
  sendTelegramMessage: async (chatId: string, text: string) => {
    hoisted.sent.push([chatId, text]);
    return { status: 'sent' };
  },
}));

import { POST } from '../route';

const ID = '0b8f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4';
const SECRET = 'test-webhook-secret';
let updateId = 1000;

function post(body: Record<string, unknown>): Promise<Response> {
  updateId += 1;
  return POST(
    new NextRequest('https://lyra.example/api/webhooks/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': SECRET },
      body: JSON.stringify({ update_id: updateId, ...body }),
    }),
  );
}

function tap(data: string, chatId = 777) {
  return post({ callback_query: { id: `cb-${updateId}`, from: { id: chatId }, data, message: { message_id: 55, chat: { id: chatId } } } });
}

const feedbackWrites = () => (hoisted.calls as Call[]).filter((call) => call.table === 'content_feedback');

describe('telegram webhook feedback', () => {
  beforeEach(() => {
    process.env.TELEGRAM_WEBHOOK_SECRET = SECRET;
    hoisted.answer = (call) => ((call as Call).table === 'briefing_subscribers' && (call as Call).op === 'select' ? { data: { id: 'sub-1' } } : { data: null });
    hoisted.calls = [];
    hoisted.toasts = [];
    hoisted.edits = [];
    hoisted.sent = [];
  });
  afterEach(() => {
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
  });

  it('records a 👎 against the generation and offers the reasons', async () => {
    const res = await tap(`fb:${ID}:d`);
    expect(res.status).toBe(200);
    expect(feedbackWrites()[0]).toMatchObject({ op: 'upsert', payload: { generation_id: ID, reader_ref: 'sub:sub-1', rating: 'down', pillar: null, telegram_message_id: 55 } });
    expect(hoisted.toasts.at(-1)?.[1]).toBe('Thanks. What fell short?');
    expect(hoisted.edits).toEqual([['777', 55, reasonKeyboard(ID, 'down')]]);
  });

  it('records the reason and leaves a noted button; change goes back to the vote without writing', async () => {
    await tap(`fb:${ID}:d:cla`);
    expect(feedbackWrites()[0]).toMatchObject({ payload: { rating: 'down', pillar: 'clarity' } });
    expect(hoisted.toasts.at(-1)?.[1]).toBe('Thanks - noted.');
    expect(hoisted.edits.at(-1)?.[2]).toEqual(notedKeyboard(ID));

    hoisted.calls = [];
    await tap(`fb:${ID}:c`);
    expect(feedbackWrites()).toEqual([]);
    expect(hoisted.edits.at(-1)?.[2]).toEqual(voteKeyboard(ID, 'https://lyra.example/updates'));
  });

  it('says honestly when feedback cannot be saved yet, and keeps the buttons so the reader can retry', async () => {
    hoisted.answer = (call) =>
      (call as Call).table === 'content_feedback' ? { error: { code: 'PGRST205', message: 'schema cache' } } : { data: null };
    await tap(`fb:${ID}:u`);
    expect(hoisted.toasts.at(-1)?.[1]).toMatch(/not being saved yet/);
    expect(hoisted.edits).toEqual([]);
  });

  it('stops the spinner on data it does not know and touches nothing', async () => {
    await tap('something:else');
    expect(hoisted.toasts.at(-1)).toEqual([expect.any(String), undefined]);
    expect(hoisted.calls).toEqual([]);
    expect(hoisted.edits).toEqual([]);
  });

  it('keeps a reply to a Lyra message as a note on its generation', async () => {
    await post({
      message: {
        message_id: 90,
        text: 'too many numbers in the setups bit',
        chat: { id: 777 },
        from: { id: 777 },
        reply_to_message: { message_id: 55, from: { id: 1, is_bot: true }, reply_markup: notedKeyboard(ID) },
      },
    });
    expect(feedbackWrites()[0]).toMatchObject({ payload: { generation_id: ID, note: 'too many numbers in the setups bit', telegram_message_id: 55 } });
    expect(hoisted.sent.at(-1)?.[1]).toMatch(/^Thanks - noted\./);
  });

  it('answers an opt-out written as a sentence with how to stop, not only "noted"', async () => {
    await post({
      message: { message_id: 92, text: 'please stop sending these', chat: { id: 777 }, from: { id: 777 }, reply_to_message: { message_id: 55, from: { id: 1, is_bot: true }, reply_markup: voteKeyboard(ID) } },
    });
    expect(hoisted.sent.at(-1)?.[1]).toMatch(/reply STOP on its own\.$/);
  });

  it('does not mistake a stop-loss for an opt-out, and hints even under a message without buttons', async () => {
    await post({
      message: { message_id: 93, text: 'move my stop on AMD', chat: { id: 777 }, from: { id: 777 }, reply_to_message: { message_id: 55, from: { id: 1, is_bot: true }, reply_markup: voteKeyboard(ID) } },
    });
    expect(hoisted.sent.at(-1)?.[1]).not.toMatch(/reply STOP/);
    await post({ message: { message_id: 94, text: 'please stop sending these', chat: { id: 777 }, from: { id: 777 }, reply_to_message: { message_id: 54, from: { id: 1, is_bot: true } } } });
    expect(hoisted.sent.at(-1)?.[1]).toMatch(/^Thanks\. To rate a message from Lyra.*reply STOP on its own\.$/);
  });

  it('never swallows a command: STOP sent as a reply still unsubscribes', async () => {
    hoisted.answer = () => ({ data: [{ id: 'sub-1' }] });
    await post({
      message: { message_id: 91, text: 'STOP', chat: { id: 777 }, from: { id: 777 }, reply_to_message: { message_id: 55, from: { id: 1, is_bot: true }, reply_markup: voteKeyboard(ID) } },
    });
    expect(feedbackWrites()).toEqual([]);
    expect((hoisted.calls as Call[]).some((call) => call.table === 'briefing_subscribers' && call.op === 'update')).toBe(true);
    expect(hoisted.sent.at(-1)?.[1]).toMatch(/subscription has ended/);
  });

  it.each(['STOP', '/unsubscribe', '/stop'])('%s also takes the chat off the linked record', async (text) => {
    hoisted.unlinks = [];
    hoisted.hadLink = true;
    hoisted.answer = () => ({ data: null });
    await post({ message: { message_id: 92, text, chat: { id: 888 }, from: { id: 888 } } });
    expect(hoisted.unlinks).toEqual(['888']);
    // A link was removed, so the reply does not say nothing changed.
    expect(hoisted.sent.at(-1)?.[1]).toMatch(/no longer connected to your Lyra account/);
    hoisted.hadLink = false;
  });

  it('STOP that left the connection in place does not also say it is gone, though the link came off', async () => {
    hoisted.hadLink = true;
    hoisted.answer = (call) => {
      const { table, op } = call as Call;
      if ((table === 'telegram_chat_proofs' && op === 'delete') || (table === 'notification_channels' && op === 'update')) return { data: null, error: { message: 'timeout' } };
      return table === 'telegram_chat_proofs' || table === 'notification_channels' ? { data: { user_id: 'u1' } } : { data: null };
    };
    await post({ message: { message_id: 93, text: 'STOP', chat: { id: 999 }, from: { id: 999 } } });
    expect(hoisted.sent.at(-1)?.[1]).toBe('Your STOP did not go through completely, so something may still be on. Send STOP again in a minute.');
    hoisted.hadLink = false;
  });

  it('still refuses an update without the secret', async () => {
    const res = await POST(
      new NextRequest('https://lyra.example/api/webhooks/telegram', { method: 'POST', body: JSON.stringify({ update_id: 1, callback_query: { id: 'x', from: { id: 1 }, data: `fb:${ID}:u` } }) }),
    );
    expect(res.status).toBe(401);
    expect(hoisted.toasts).toEqual([]);
  });
});

describe('telegram webhook: the buttons under a scheduled message', () => {
  const writes = () => (hoisted.calls as Call[]).filter((call) => call.op === 'upsert');
  const account = (call: unknown) => (['notification_channels', 'telegram_chat_proofs'].includes((call as Call).table) ? { data: { user_id: 'u1' } } : { data: { muted_symbols: ['TSLA'] } });

  beforeEach(() => {
    process.env.TELEGRAM_WEBHOOK_SECRET = SECRET;
    hoisted.answer = account;
    hoisted.calls = [];
    hoisted.toasts = [];
    hoisted.sent = [];
  });
  afterEach(() => {
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
  });

  it('mutes the tapped name beside the earlier ones', async () => {
    await tap('act:x:NVDA', 881);
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ table: 'user_alert_preferences', payload: { user_id: 'u1', muted_symbols: ['TSLA', 'NVDA'] } });
    expect(hoisted.sent).toEqual([['881', 'Alerts about NVDA are muted. /muted lists your muted names.']]);
  });

  it('undoes it', async () => {
    await tap('act:u:TSLA', 882);
    expect(writes()[0]).toMatchObject({ payload: { muted_symbols: [] } });
    expect(hoisted.sent).toEqual([['882', 'Alerts about TSLA are on again.']]);
  });

  it('does nothing for a tap in a group, beyond stopping the spinner', async () => {
    await post({ callback_query: { id: 'cb-group', from: { id: 883 }, data: 'act:x:NVDA', message: { message_id: 55, chat: { id: -100883 } } } });
    expect(writes()).toHaveLength(0);
    expect(hoisted.sent).toHaveLength(0);
    expect(hoisted.toasts.map(([id]) => id)).toEqual(['cb-group']);
  });
});
