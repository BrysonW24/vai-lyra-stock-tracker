/**
 * One plain message to the owner's own ops chat, and to nobody else - SERVER-ONLY.
 *
 * It uses OPS_TELEGRAM_BOT_TOKEN and OPS_TELEGRAM_CHAT_ID on the app's host, the pair the free pool's
 * tripwire uses (src/lib/ai/pool-tally.ts). It never reads a reader's channel, a friends list or the app's
 * own bot, so what is sent here cannot reach a reader. With either one missing nothing is sent.
 */
const SEND_LIMIT_MS = 3_000;

function opsChat(): { token: string; chat: string } | null {
  const token = process.env.OPS_TELEGRAM_BOT_TOKEN?.trim();
  const chat = process.env.OPS_TELEGRAM_CHAT_ID?.trim();
  return token && chat ? { token, chat } : null;
}

export const ownerAlertReady = (): boolean => opsChat() !== null;

/** True only when Telegram said yes. Never throws, and never logs: the address holds the bot's token. */
export async function sendOwnerAlert(text: string): Promise<boolean> {
  const ops = opsChat();
  if (!ops) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${ops.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: ops.chat, text }),
      signal: AbortSignal.timeout(SEND_LIMIT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}
