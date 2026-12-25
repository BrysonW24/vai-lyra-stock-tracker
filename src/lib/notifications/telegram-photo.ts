/**
 * Sends one picture to a Telegram chat with words under it - SERVER-ONLY.
 *
 * The picture is uploaded as a file in the request itself. It is never put at a web address, because what it
 * shows can be one person's own money.
 *
 * It never throws. What it returns says which of three things happened, because what may be done next differs:
 * after "refused" nothing arrived, so the words can still go alone; after "unknown" the picture may have
 * arrived, so nothing more is sent.
 */
import { SEND_TIMEOUT_MS } from './delivery-kind';
import { redactBotToken } from './telegram';

const TELEGRAM_API_BASE = 'https://api.telegram.org';
const PNG = [0x89, 0x50, 0x4e, 0x47];

export type PhotoOutcome =
  | { status: 'sent'; messageId?: string }
  | { status: 'refused'; errorMessage: string }
  | { status: 'unknown'; errorMessage: string };

export interface SendPhotoOptions {
  parseMode?: 'HTML';
  /** Inline buttons under the picture (an `inline_keyboard` object). */
  replyMarkup?: unknown;
  /** How long to wait for Telegram's answer, 8 seconds unless given. */
  timeoutMs?: number;
}

export const isPng = (bytes: Uint8Array): boolean => bytes.length > PNG.length && PNG.every((byte, i) => bytes[i] === byte);

export async function sendTelegramPhoto(chatId: string, png: Uint8Array, caption: string, options: SendPhotoOptions = {}): Promise<PhotoOutcome> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return { status: 'refused', errorMessage: 'telegram sendPhoto: no bot is set up' };
  if (!chatId.trim() || !isPng(png)) return { status: 'refused', errorMessage: 'telegram sendPhoto: a chat and a picture are required' };

  const form = new FormData();
  form.set('chat_id', chatId);
  form.set('photo', new Blob([png.slice().buffer as ArrayBuffer], { type: 'image/png' }), 'lyra.png');
  if (caption.trim()) form.set('caption', caption);
  if (options.parseMode) form.set('parse_mode', options.parseMode);
  if (options.replyMarkup) form.set('reply_markup', JSON.stringify(options.replyMarkup));

  const timeoutMs = options.timeoutMs ?? SEND_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${TELEGRAM_API_BASE}/bot${token}/sendPhoto`, { method: 'POST', body: form, signal: controller.signal });
    const raw = await res.text();
    let parsed: { ok?: boolean; description?: string; result?: { message_id?: number } } = {};
    try {
      parsed = JSON.parse(raw) as typeof parsed;
    } catch {
      // Not Telegram's own answer (a proxy's error page): nothing is known about the picture.
    }
    if (res.ok && parsed.ok === true) return { status: 'sent', ...(parsed.result?.message_id != null ? { messageId: String(parsed.result.message_id) } : {}) };
    const said = redactBotToken(`telegram sendPhoto ${res.status}: ${parsed.description ?? raw.slice(0, 200)}`, token);
    // Only Telegram's own "ok: false" is a refusal.
    return { status: parsed.ok === false ? 'refused' : 'unknown', errorMessage: said };
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError';
    const message = err instanceof Error ? err.message : 'unknown send error';
    return { status: 'unknown', errorMessage: redactBotToken(aborted ? `telegram sendPhoto timed out after ${timeoutMs}ms` : `telegram sendPhoto failed: ${message}`, token) };
  } finally {
    clearTimeout(timer);
  }
}
