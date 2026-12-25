/**
 * A picture sent to a Telegram chat, and what each of Telegram's answers allows next. The bot token is made up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isPng, sendTelegramPhoto } from '../telegram-photo';

const TOKEN = '123456:made-up-token';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const answer = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

let calls: Array<{ url: string; form: FormData }>;
function telegram(reply: () => Response | Promise<Response>) {
  vi.stubGlobal('fetch', async (url: string, init: { body: FormData }) => {
    calls.push({ url, form: init.body });
    return reply();
  });
}

beforeEach(() => {
  calls = [];
  vi.stubEnv('TELEGRAM_BOT_TOKEN', TOKEN);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('sending a picture', () => {
  it('uploads the picture itself with the words and the buttons, and gives no address for it', async () => {
    telegram(() => answer(200, { ok: true, result: { message_id: 77 } }));
    const markup = { inline_keyboard: [[{ text: 'Open', url: 'https://lyra.test/x' }]] };
    expect(await sendTelegramPhoto('101', PNG, '<b>Hello</b>', { parseMode: 'HTML', replyMarkup: markup })).toEqual({ status: 'sent', messageId: '77' });
    expect(calls).toHaveLength(1);
    const { url, form } = calls[0]!;
    expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/sendPhoto`);
    expect(form.get('chat_id')).toBe('101');
    expect(form.get('caption')).toBe('<b>Hello</b>');
    expect(form.get('parse_mode')).toBe('HTML');
    expect(JSON.parse(String(form.get('reply_markup')))).toEqual(markup);
    const photo = form.get('photo') as Blob;
    expect(typeof photo).toBe('object');
    expect([...new Uint8Array(await photo.arrayBuffer())]).toEqual([...PNG]);
  });

  it('says "refused" only when Telegram itself said no, and never repeats the bot token', async () => {
    telegram(() => answer(400, { ok: false, description: `Bad Request: wrong file, bot${TOKEN}` }));
    const refused = await sendTelegramPhoto('101', PNG, 'Hello');
    expect(refused.status).toBe('refused');
    expect(JSON.stringify(refused)).not.toContain('made-up-token');
    expect(JSON.stringify(refused)).toContain('sendPhoto 400');
  });

  it('says "unknown" when there was no clear answer, because the picture may have arrived', async () => {
    telegram(() => answer(502, '<html>Bad gateway</html>'));
    expect((await sendTelegramPhoto('101', PNG, 'Hello')).status).toBe('unknown');
    telegram(() => {
      throw new Error(`socket hang up at bot${TOKEN}`);
    });
    const dropped = await sendTelegramPhoto('101', PNG, 'Hello');
    expect(dropped.status).toBe('unknown');
    expect(JSON.stringify(dropped)).not.toContain('made-up-token');
  });

  it('sends nothing with no bot, no chat, or something that is not a picture', async () => {
    telegram(() => answer(200, { ok: true }));
    expect((await sendTelegramPhoto('', PNG, 'Hello')).status).toBe('refused');
    expect((await sendTelegramPhoto('101', new Uint8Array([1, 2, 3, 4, 5]), 'Hello')).status).toBe('refused');
    vi.stubEnv('TELEGRAM_BOT_TOKEN', '');
    expect((await sendTelegramPhoto('101', PNG, 'Hello')).status).toBe('refused');
    expect(calls).toHaveLength(0);
  });

  it('knows a PNG by its first bytes', () => {
    expect(isPng(PNG)).toBe(true);
    expect(isPng(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39]))).toBe(false);
    expect(isPng(new Uint8Array())).toBe(false);
  });
});
