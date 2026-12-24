import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendTelegramMessage } from '../telegram';
import { visibleText } from '../telegram-templates';
import { fakeTelegram } from './fake-telegram';

const TOKEN = '123456:test-token-never-real';
let key = 0;
const send = (text: string, html = true) => sendTelegramMessage('41', text, `send-${(key += 1)}`, html ? { parseMode: 'HTML' } : {});
const use = (telegram: ReturnType<typeof fakeTelegram>) => {
  vi.stubGlobal('fetch', telegram.fetch);
  return telegram;
};
/** A list of linked names: short to read, long as HTML. */
const links = (count: number) => Array.from({ length: count }, (_, i) => `<a href="https://example.test/tickers/NAME${i}">N${i}</a> +1.2%`).join(' · ');

beforeEach(() => {
  vi.stubEnv('TELEGRAM_BOT_TOKEN', TOKEN);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('a formatted message', () => {
  it('goes whole, however long its HTML is, while the text a reader sees fits', async () => {
    const telegram = use(fakeTelegram());
    const text = links(120);
    expect(text.length).toBeGreaterThan(4096);
    expect(visibleText(text).length).toBeLessThan(4096);
    expect((await send(text)).status).toBe('sent');
    expect(telegram.bodies).toEqual([expect.objectContaining({ text, parse_mode: 'HTML' })]);
  });

  it('is refused before anything is sent when the text a reader sees is too long', async () => {
    const telegram = use(fakeTelegram());
    const sent = await send(`<b>${'x'.repeat(4097)}</b>`);
    expect(sent).toMatchObject({ status: 'failed', errorMessage: 'telegram: not sent, 4097 characters is over the limit of 4096' });
    expect(telegram.bodies).toHaveLength(0);
    expect((await send(`<b>${'x'.repeat(4096)}</b>`)).status).toBe('sent');
  });
});

describe('the plain-text retry', () => {
  it('shows no tags or escapes, and keeps the buttons', async () => {
    const telegram = use(fakeTelegram());
    const replyMarkup = { inline_keyboard: [[{ text: 'Open', url: 'https://example.test' }]] };
    const sent = await sendTelegramMessage('41', '<b>Up <i>today</b> · <a href="https://example.test">A &amp; B</a>', 'retry-plain', { parseMode: 'HTML', replyMarkup });
    expect(sent.status).toBe('sent');
    expect(telegram.delivered).toEqual([expect.objectContaining({ text: 'Up today · A & B', reply_markup: replyMarkup })]);
    expect(telegram.delivered[0]).not.toHaveProperty('parse_mode');
  });

  it('gets its own time, however slowly the first try was refused', async () => {
    vi.useFakeTimers();
    const telegram = use(fakeTelegram([7_000, 7_000]));
    const sending = send('<b>open');
    await vi.advanceTimersByTimeAsync(14_000);
    expect((await sending).status).toBe('sent');
    expect(telegram.bodies).toHaveLength(2);
  });

  it('says both reasons when it fails too, without the bot token', async () => {
    vi.useFakeTimers();
    use(fakeTelegram([0, 60_000]));
    const sending = send(`<b>open bot${TOKEN}`);
    await vi.advanceTimersByTimeAsync(8_000);
    const sent = await sending;
    expect(sent.status).toBe('failed');
    expect(sent.errorMessage).toContain('timed out after 8000ms (plain-text retry, after 400: Bad Request: can\'t parse entities');
    expect(sent.errorMessage).not.toContain(TOKEN);
  });
});

describe('a plain message', () => {
  it('is cut at the limit, never through an emoji', async () => {
    const telegram = use(fakeTelegram());
    expect((await send(`${'x'.repeat(4095)}🔺 and more`, false)).status).toBe('sent');
    expect(telegram.delivered[0]!.text).toBe('x'.repeat(4095));
    expect((await send('y'.repeat(5000), false)).status).toBe('sent');
    expect(telegram.delivered[1]!.text).toHaveLength(4096);
  });

  it('does not send again when the first try timed out: it may have arrived', async () => {
    vi.useFakeTimers();
    const telegram = use(fakeTelegram([60_000]));
    const sending = send('<b>fine</b>');
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await sending).toMatchObject({ status: 'failed', errorMessage: 'telegram sendMessage timed out after 8000ms' });
    expect(telegram.bodies).toHaveLength(1);
  });
});

describe('with delivery recovery on', () => {
  const answer = (body: unknown, status: number) => vi.stubGlobal('fetch', async () => (typeof body === 'string' ? new Response(body, { status }) : Response.json(body, { status })));

  it('says which failures are safe to try again', async () => {
    vi.stubEnv('DELIVERY_RECOVERY', 'on');
    answer({ ok: false, error_code: 429, description: 'Too Many Requests: retry after 30' }, 429);
    expect(await send('hello', false)).toMatchObject({ status: 'failed', failureKind: 'refused_retry' });
    answer({ ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }, 403);
    expect(await send('hello', false)).toMatchObject({ status: 'failed', failureKind: 'refused_final' });
    answer('<html>Bad gateway</html>', 502);
    expect(await send('hello', false)).toMatchObject({ status: 'failed', failureKind: 'unknown' });
    expect(await send(`<b>${'x'.repeat(4097)}</b>`)).toMatchObject({ status: 'failed', failureKind: 'refused_final' });
  });

  it('does not call a send delivered without a message number', async () => {
    answer({ ok: true, result: {} }, 200);
    expect((await send('hello', false)).status).toBe('sent');
    vi.stubEnv('DELIVERY_RECOVERY', 'on');
    expect(await send('hello', false)).toMatchObject({ status: 'failed', failureKind: 'unknown' });
    answer({ ok: true, result: { message_id: 7 } }, 200);
    expect(await send('hello', false)).toMatchObject({ status: 'sent', providerMessageId: '7' });
  });

  it.each(['on', 'off'])('waits as long as the caller asks with the switch %s, and calls a timeout unknown', async (recovery) => {
    vi.useFakeTimers();
    vi.stubEnv('DELIVERY_RECOVERY', recovery);
    const patient = () => sendTelegramMessage('41', 'hello', `send-${(key += 1)}`, { timeoutMs: 20_000 });
    use(fakeTelegram([15_000]));
    const slow = patient();
    await vi.advanceTimersByTimeAsync(15_000);
    expect((await slow).status).toBe('sent');
    use(fakeTelegram([30_000]));
    const never = patient();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await never).toMatchObject({ status: 'failed', failureKind: 'unknown', errorMessage: 'telegram sendMessage timed out after 20000ms' });
  });

  it.each(['on', 'off'])('gives up after 8 seconds when nobody asked for longer, with the switch %s', async (recovery) => {
    vi.useFakeTimers();
    vi.stubEnv('DELIVERY_RECOVERY', recovery);
    use(fakeTelegram([15_000]));
    const slow = send('hello', false);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await slow).toMatchObject({ status: 'failed', errorMessage: 'telegram sendMessage timed out after 8000ms' });
  });
});
