import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '@/lib/__tests__/fake-supabase';
import { menuFor } from '@/lib/notifications/telegram-menu';
import { parseMessage } from '@/lib/notifications/telegram-commands';
import { POST } from '../route';

const f = vi.hoisted(() => ({ paired: false, sent: vi.fn(), write: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServiceClient: () => fakeSupabase(({ table, op }) => {
    if (['insert', 'update', 'upsert', 'delete'].includes(op)) f.write(table);
    if (f.paired && (table === 'notification_channels' || table === 'telegram_chat_proofs')) return { data: { user_id: 'test' } };
    return { data: table === 'watchlist_items' || table === 'notification_events' ? [] : null };
  }).client,
  getSessionUser: async () => null,
}));
vi.mock('@/lib/notifications/telegram', async (original) => ({
  ...(await original<typeof import('@/lib/notifications/telegram')>()),
  sendTelegramMessage: f.sent,
}));

const origin = 'https://lyra.example';
let id = 60000;
async function say(command: string) {
  ++id;
  const res = await POST(new NextRequest(origin + '/api/webhooks/telegram', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'local-fixture' },
    body: JSON.stringify({ update_id: id, message: { message_id: id, text: command, chat: { id, type: 'private' }, from: { id } } }),
  }));
  expect(res.status).toBe(200);
  expect(f.sent).toHaveBeenCalledOnce();
  const [chat, text, , options] = f.sent.mock.calls[0]!;
  expect(chat).toBe(String(id));
  const buttons = (options?.replyMarkup?.inline_keyboard ?? []).flat() as { url: string; text: string }[];
  for (const button of buttons) {
    expect(new URL(button.url).origin).toBe(origin);
    expect(new URL(button.url).search).toBe('');
    expect(button.text.length).toBeLessThan(28);
  }
  return { text: String(text), paths: buttons.map((button) => new URL(button.url).pathname) };
}

beforeEach(() => {
  vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', 'local-fixture');
  vi.stubEnv('CIRCLE_INVITE_CODE', '');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', origin);
  vi.stubEnv('FREE_BRIEFING_ENABLED', '');
  vi.stubEnv('SUBSCRIBER_BRIEFING_ENABLED', '');
  f.paired = false;
  f.sent.mockReset().mockResolvedValue({ status: 'sent' });
  f.write.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  expect(f.write).not.toHaveBeenCalled();
});

describe.each([false, true])('private slash menu, paired = %s', (paired) => {
  it.each(menuFor('default').map((row) => row.command))('/%s gives one concise reply with no mutations', async (name) => {
    f.paired = paired;
    const { text } = await say('/' + name);
    expect(text).not.toMatch(/Unknown command|Something went wrong|not wired|in-memory|webhook|order intent|\/approve|\/reject|\/killswitch|\/subscribe/iu);
    expect(text.length).toBeLessThan(440);
    expect(text.split('\n').length).toBeLessThanOrEqual(14);
    expect(text.match(/\p{Extended_Pictographic}/gu)?.length ?? 0).toBeLessThanOrEqual(2);
    for (const match of text.matchAll(/(?:^|\s)\/([a-z_]+)/g)) {
      expect(parseMessage('/' + match[1])).not.toMatchObject({ command: 'unknown' });
    }
    if (name === 'status') {
      expect(text).toContain(paired ? 'Account · Connected' : 'Account · Not linked');
      expect(text.match(/Evening briefing/g)).toHaveLength(1);
      expect(text).not.toMatch(/https?:/);
    }
  });
});

it.each(['/', 'What can I do?', 'What commands are available?', 'What’s available to me?', '/features', '/menu', '/commands', 'help', '/HELP@viva_lyra_trading_bot', '/help'])('recovers %s without a wall of text', async (query) => {
  const { text, paths } = await say(query);
  expect(text).toContain('/status');
  expect(text).toContain('/today');
  expect(text).toContain('/connect');
  expect(paths).toEqual(['/telegram', '/telegram']);
  expect(f.sent.mock.calls[0]![3].replyMarkup.inline_keyboard[0][0].url).toBe(origin + '/telegram#commands');
});
it.each([
  ['/start', '/telegram'], ['/link', '/account/notifications'], ['/setup', '/account/notifications'],
  ['/book', '/portfolio'], ['/watchlist', '/watchlist'], ['/read', '/updates'], ['/updates', '/updates'],
  ['/paper', '/paper-bot'], ['/levels', '/account/notifications'], ['/brief', '/subscribe'],
])('%s offers a working destination %s', async (query, destination) => {
  expect((await say(query)).paths).toContain(destination);
});
it('keeps a typo private and offers a way back', async () => {
  const { text } = await say('/stats private-payload');
  expect(text).not.toContain('private-payload');
  expect(text).toContain('/help');
});
it.each([['', ''], ['1', ''], ['', '1'], ['1', '1']])('only promises delivery with both switches on (%s,%s)', async (publish, send) => {
  vi.stubEnv('FREE_BRIEFING_ENABLED', publish);
  vi.stubEnv('SUBSCRIBER_BRIEFING_ENABLED', send);
  const { text } = await say('/briefing');
  expect(text.includes('Delivery is paused')).toBe(!(publish && send));
});
