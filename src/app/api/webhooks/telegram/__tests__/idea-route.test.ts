/** /idea through the webhook: only for someone using Lyra, and the preview's own button posts it. */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({
  sent: [] as Array<[string, string]>,
  posted: [] as string[],
  usesLyra: true,
}));

vi.mock('@/lib/supabase/server', () => ({ createSupabaseServiceClient: () => null, getSessionUser: async () => null }));
vi.mock('@/lib/ideas/personal', () => ({ personalForChat: async () => (hoisted.usesLyra ? { tickers: ['NVDA'] } : null), symbolsFor: async () => [] }));
vi.mock('@/lib/notifications/telegram', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notifications/telegram')>()),
  answerCallbackQuery: async () => ({ ok: true }),
  editMessageReplyMarkup: async () => ({ ok: true }),
  sendTelegramMessage: async (chatId: string, text: string) => {
    hoisted.sent.push([chatId, text]);
    return { status: 'sent' };
  },
}));

import { POST } from '../route';

const SECRET = 'test-webhook-secret';
let updateId = 9000;

const post = (body: Record<string, unknown>): Promise<Response> => {
  updateId += 1;
  return POST(
    new NextRequest('https://lyra.example/api/webhooks/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': SECRET },
      body: JSON.stringify({ update_id: updateId, ...body }),
    }),
  );
};
const say = (text: string, id: number) => post({ message: { message_id: 1, text, chat: { id, type: 'private' }, from: { id, first_name: 'Sam' } } });

beforeEach(() => {
  vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', SECRET);
  vi.stubEnv('GITHUB_FEEDBACK_TOKEN', 'test-token');
  vi.stubEnv('GITHUB_FEEDBACK_REPO', 'owner/repo');
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    hoisted.posted.push(JSON.parse(init.body).body);
    return new Response(JSON.stringify({ html_url: 'https://github.example/issues/2' }), { status: 201 });
  });
  hoisted.sent.length = 0;
  hoisted.posted.length = 0;
  hoisted.usesLyra = true;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('telegram webhook - /idea', () => {
  it('previews the cleaned words, then posts them on the tap', async () => {
    await say('/idea show NVDA news first', 41);
    const preview = hoisted.sent[0]![1];
    expect(preview).toContain('[ticker removed] news first');
    expect(hoisted.posted).toHaveLength(0);
    await post({ callback_query: { id: 'i1', from: { id: 41, first_name: 'Sam' }, data: 'idea:post', message: { message_id: 5, text: preview, chat: { id: 41 } } } });
    expect(hoisted.posted[0]).toContain('[ticker removed] news first');
    expect(hoisted.sent[1]![1]).toContain('https://github.example/issues/2');
  });

  it('gives a stranger, or a bot with no token, the old answer', async () => {
    hoisted.usesLyra = false;
    await say('/idea anything', 42);
    hoisted.usesLyra = true;
    vi.stubEnv('GITHUB_FEEDBACK_TOKEN', '');
    await say('/idea anything', 43);
    expect(hoisted.sent.map(([, text]) => text.includes('Unknown command'))).toEqual([true, true]);
  });
});
