/**
 * Telegram delivery adapter - SERVER-ONLY. [Part 8]
 *
 * Reads TELEGRAM_BOT_TOKEN from server-side env at call time. This module must never
 * be imported from a client component and the token must never appear in a
 * NEXT_PUBLIC_* variable, a log line, or an error string (see redactBotToken below).
 *
 * Design rules:
 * - sendTelegramMessage NEVER throws. Every outcome is returned as a
 *   DeliveryRecord-shaped result (src/lib/notifications/types.ts) so callers can
 *   persist or log it without try/catch ceremony.
 * - When no token is configured the send becomes a no-op "demo_logged" record, which
 *   keeps demo mode honest: nothing silently pretends to deliver.
 * - Idempotency keys are deduped best-effort in process memory. Serverless instances
 *   do not share memory, so production-grade exactly-once needs the delivery log
 *   table (see docs/integrations/telegram.md - replay and idempotency).
 */
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { kindOfError, kindOfReply, recoveryOn, RECOVERY_SEND_TIMEOUT_MS } from './delivery-kind';
import { visibleText } from './telegram-templates';
import type { DeliveryRecord } from './types';

const TELEGRAM_API_BASE = 'https://api.telegram.org';
const SEND_TIMEOUT_MS = 8_000;
/** Telegram counts the characters left once the markup is read, in UTF-16 units. */
const TELEGRAM_TEXT_LIMIT = 4_096;

// --- best-effort in-memory idempotency --------------------------------------

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1_000;
const MAX_TRACKED_KEYS = 5_000;
const sentKeys = new Map<string, number>();

function pruneSentKeys(nowMs: number): void {
  if (sentKeys.size < MAX_TRACKED_KEYS) return;
  for (const [key, recordedAt] of sentKeys) {
    if (nowMs - recordedAt > IDEMPOTENCY_TTL_MS) sentKeys.delete(key);
  }
  // Hard cap: if still oversized after TTL pruning, drop oldest insertion order.
  while (sentKeys.size >= MAX_TRACKED_KEYS) {
    const oldest = sentKeys.keys().next().value;
    if (oldest === undefined) break;
    sentKeys.delete(oldest);
  }
}

// --- token redaction ---------------------------------------------------------

/**
 * Strip the bot token from any string that might be logged or stored. Covers both
 * the literal configured token and the generic `bot<digits>:<secret>` URL shape so
 * provider error bodies can never leak credentials.
 */
export function redactBotToken(message: string, token?: string): string {
  let safe = message;
  if (token && token.length > 0) safe = safe.split(token).join('[REDACTED_BOT_TOKEN]');
  return safe.replace(/bot\d+:[A-Za-z0-9_-]+/g, 'bot[REDACTED_BOT_TOKEN]');
}

// --- sendMessage -------------------------------------------------------------

export interface SendTelegramOptions {
  /** Originating NotificationEvent id when known - defaults to the idempotency key. */
  eventId?: string;
  /** Owning user id when known - 'unpaired' otherwise (webhook replies pre-pairing). */
  userId?: string;
  attempt?: number;
  /**
   * Telegram parse mode. Omit for plain text. 'HTML' unlocks the rich layout built by
   * telegram-templates.ts - but Telegram rejects the ENTIRE message with a 400 if the
   * markup is malformed, so only pass it for text from a renderer that escapes its inputs.
   */
  parseMode?: 'HTML' | 'MarkdownV2';
  /** Inline buttons under the message (an `inline_keyboard` object). Kept on the plain-text retry. */
  replyMarkup?: unknown;
}

/** Plain text cut to Telegram's limit, never through the middle of an emoji: Telegram refuses half of one. */
function clipText(text: string): string {
  const cut = text.slice(0, TELEGRAM_TEXT_LIMIT);
  return cut.length < text.length && /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

interface TelegramSendResponse {
  ok?: boolean;
  description?: string;
  result?: { message_id?: number };
}

interface TelegramReply {
  status: number;
  sent: boolean;
  /** Telegram's own JSON said ok: false. Only that is a refusal. */
  saidNo: boolean;
  messageId?: number;
  description: string;
}

/** One sendMessage call with a timer of its own. Throws when it is not answered in time. */
async function postMessage(token: string, payload: Record<string, unknown>, timeoutMs = SEND_TIMEOUT_MS): Promise<TelegramReply> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${TELEGRAM_API_BASE}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const raw = await res.text();
    let parsed: TelegramSendResponse = {};
    try {
      parsed = JSON.parse(raw) as TelegramSendResponse;
    } catch {
      // Non-JSON body (proxy error page etc.) - its start stands in for the description.
    }
    return {
      status: res.status,
      sent: res.ok && parsed.ok === true,
      saidNo: parsed.ok === false,
      messageId: parsed.result?.message_id,
      description: parsed.description ?? raw.slice(0, 200),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Send one Telegram message to a chat id. Never throws - inspect `status` on the
 * returned DeliveryRecord ('sent' | 'failed' | 'suppressed' | 'demo_logged').
 */
export async function sendTelegramMessage(
  chatId: string,
  text: string,
  idempotencyKey: string,
  options: SendTelegramOptions = {},
): Promise<DeliveryRecord> {
  const nowMs = Date.now();
  const base: Omit<DeliveryRecord, 'status'> = {
    id: randomUUID(),
    eventId: options.eventId ?? idempotencyKey,
    userId: options.userId ?? 'unpaired',
    channel: 'telegram',
    destination: chatId,
    attempt: options.attempt ?? 1,
    createdAt: new Date(nowMs).toISOString(),
  };

  if (!chatId.trim() || !text.trim() || !idempotencyKey.trim()) {
    return { ...base, status: 'failed', failureKind: 'refused_final', errorMessage: 'telegram: chatId, text, and idempotencyKey are required' };
  }

  pruneSentKeys(nowMs);
  if (sentKeys.has(idempotencyKey)) {
    return {
      ...base,
      status: 'suppressed',
      errorMessage: 'duplicate idempotency key (best-effort in-memory dedupe)',
    };
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    // No token configured: honest no-op. Log enough to debug, never the message body.
    console.info(
      JSON.stringify({ at: 'telegram.send', status: 'demo_logged', destination: chatId, idempotencyKey }),
    );
    return { ...base, status: 'demo_logged' };
  }

  // Formatted text is never cut: a cut can land inside a tag, and Telegram refuses the whole message.
  // The caller splits a long one (daily-read.ts) or it is refused here, before anything is sent.
  if (options.parseMode === 'HTML') {
    const characters = visibleText(text).length;
    if (characters > TELEGRAM_TEXT_LIMIT) {
      return { ...base, status: 'failed', failureKind: 'refused_final', errorMessage: `telegram: not sent, ${characters} characters is over the limit of ${TELEGRAM_TEXT_LIMIT}` };
    }
  }

  // Why the formatted try was refused, kept so a retry that also fails still says so.
  let refused = '';
  // With recovery on Telegram gets longer to answer: a slow yes or no beats a fast unknown.
  const recovery = recoveryOn();
  const timeoutMs = recovery ? RECOVERY_SEND_TIMEOUT_MS : SEND_TIMEOUT_MS;
  try {
    const basePayload = {
      chat_id: chatId,
      disable_web_page_preview: true,
      ...(options.replyMarkup ? { reply_markup: options.replyMarkup } : {}),
    };

    let reply = await postMessage(token, options.parseMode ? { ...basePayload, text, parse_mode: options.parseMode } : { ...basePayload, text: clipText(text) }, timeoutMs);

    // Telegram 400s the WHOLE message on malformed markup. An alert is worth more than its
    // formatting, so retry once as plain text rather than let a rendering bug swallow it.
    const isParseFailure =
      options.parseMode !== undefined &&
      reply.status === 400 &&
      /can't parse entities|unsupported start tag|unclosed|entity/i.test(reply.description);
    if (isParseFailure) {
      refused = ` (plain-text retry, after 400: ${reply.description})`;
      console.warn(
        JSON.stringify({
          at: 'telegram.send',
          status: 'parse_mode_fallback',
          idempotencyKey,
          detail: redactBotToken(reply.description, token).slice(0, 200),
        }),
      );
      reply = await postMessage(token, { ...basePayload, text: clipText(options.parseMode === 'HTML' ? visibleText(text) : text) }, timeoutMs);
    }

    if (!reply.sent) {
      return {
        ...base,
        status: 'failed',
        failureKind: kindOfReply(reply),
        errorMessage: redactBotToken(`telegram sendMessage ${reply.status}: ${reply.description}${refused}`, token),
      };
    }

    // The message number is the only proof of delivery Lyra can hold. Without one the outcome is unknown.
    if (recovery && !(Number.isSafeInteger(reply.messageId) && (reply.messageId ?? 0) > 0)) {
      return { ...base, status: 'failed', failureKind: 'unknown', errorMessage: `telegram sendMessage ${reply.status}: accepted without a message number${refused}` };
    }

    sentKeys.set(idempotencyKey, nowMs);
    return {
      ...base,
      status: 'sent',
      providerMessageId: reply.messageId != null ? String(reply.messageId) : undefined,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown send error';
    const aborted = err instanceof Error && err.name === 'AbortError';
    return {
      ...base,
      status: 'failed',
      failureKind: aborted ? 'unknown' : kindOfError(err),
      errorMessage: redactBotToken(
        `${aborted ? `telegram sendMessage timed out after ${timeoutMs}ms` : `telegram sendMessage failed: ${message}`}${refused}`,
        token,
      ),
    };
  }
}

// --- button taps: answerCallbackQuery / editMessageReplyMarkup -----------------

export interface TelegramCallResult {
  ok: boolean;
  /** Token-redacted reason when ok is false. */
  error?: string;
}

/** One Bot API call for the feedback buttons. Never throws; a missing token is an honest no-op. */
async function callTelegram(method: string, payload: Record<string, unknown>): Promise<TelegramCallResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return { ok: false, error: 'telegram: no bot token configured' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const res = await fetch(`${TELEGRAM_API_BASE}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const raw = await res.text();
    let parsed: { ok?: boolean; description?: string } = {};
    try {
      parsed = JSON.parse(raw) as { ok?: boolean; description?: string };
    } catch {
      /* non-JSON body - reported below */
    }
    if (!res.ok || parsed.ok !== true) {
      return { ok: false, error: redactBotToken(`telegram ${method} ${res.status}: ${(parsed.description ?? raw).slice(0, 200)}`, token) };
    }
    return { ok: true };
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError';
    const message = err instanceof Error ? err.message : 'unknown error';
    return { ok: false, error: redactBotToken(aborted ? `telegram ${method} timed out after ${SEND_TIMEOUT_MS}ms` : `telegram ${method} failed: ${message}`, token) };
  } finally {
    clearTimeout(timer);
  }
}

/** Stop the button's loading spinner, optionally with a short toast (Telegram caps it at 200 characters). */
export function answerCallbackQuery(callbackQueryId: string, text?: string): Promise<TelegramCallResult> {
  return callTelegram('answerCallbackQuery', text ? { callback_query_id: callbackQueryId, text: text.slice(0, 200) } : { callback_query_id: callbackQueryId });
}

/** Show "typing..." in a chat while an answer is being written (Telegram clears it after five seconds or on the next message). */
export function sendChatAction(chatId: string, action: 'typing' = 'typing'): Promise<TelegramCallResult> {
  return callTelegram('sendChatAction', { chat_id: chatId, action });
}

/** The command menu Telegram shows beside the text box in one chat; an empty list gives the chat the default menu back. */
export function setChatCommands(chatId: string, commands: ReadonlyArray<{ command: string; description: string }>): Promise<TelegramCallResult> {
  const scope = { type: 'chat', chat_id: chatId };
  return commands.length ? callTelegram('setMyCommands', { commands, scope }) : callTelegram('deleteMyCommands', { scope });
}

/** Swap the buttons under a message the bot sent (the feedback flow's next step). */
export function editMessageReplyMarkup(chatId: string, messageId: number, replyMarkup: unknown): Promise<TelegramCallResult> {
  return callTelegram('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: replyMarkup });
}

// --- pairing codes -----------------------------------------------------------

/**
 * One-time pairing code shape, mirroring the channel_pairing_codes table columns:
 * code_hash (sha256 hex), created_at, expires_at, used_at (null until consumed).
 * The plaintext `code` is shown to the user once in the web app and NEVER stored -
 * only the hash is persisted, so a leaked table cannot be replayed.
 */
export interface PairingCode {
  /** Plaintext 6-char code - display once, never persist. */
  code: string;
  /** sha256 hex of the normalised code - persist as channel_pairing_codes.code_hash. */
  codeHash: string;
  /** ISO timestamp - channel_pairing_codes.created_at. */
  createdAt: string;
  /** ISO timestamp 10 minutes out - channel_pairing_codes.expires_at. */
  expiresAt: string;
}

export const PAIRING_CODE_LENGTH = 6;
export const PAIRING_CODE_TTL_MINUTES = 10;
/** Unambiguous alphabet: no 0/O, 1/I/L pairs that users mistype from a phone. */
const PAIRING_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Normalise then hash a pairing code - the only form that may touch storage. */
export function hashPairingCode(code: string): string {
  return createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}

/**
 * Generate a one-time pairing code using crypto-grade randomness (randomInt). Six characters is
 * the typed form; the Telegram deep link carries a longer one (telegram-pairing.ts) because nobody
 * types it, so it can afford to be unguessable rather than merely short-lived.
 */
export function buildPairingCode(now: Date = new Date(), length: number = PAIRING_CODE_LENGTH): PairingCode {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += PAIRING_ALPHABET[randomInt(PAIRING_ALPHABET.length)];
  }
  return {
    code,
    codeHash: hashPairingCode(code),
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + PAIRING_CODE_TTL_MINUTES * 60_000).toISOString(),
  };
}
