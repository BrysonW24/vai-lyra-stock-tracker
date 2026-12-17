#!/usr/bin/env node
/**
 * (Re)register Lyra's Telegram webhook: npm run telegram:webhook [-- --check | --menu-only]
 *
 * --menu-only checks the live bot and webhook, then updates just the private command list.
 * Also registers the default command menu (contracts/telegram/commands.json).
 * Points the app bot (TELEGRAM_BOT_TOKEN) at <base>/api/webhooks/telegram with the
 * TELEGRAM_WEBHOOK_SECRET header and the update types the webhook handles. Those types come from
 * contracts/feedback/telegram-feedback.json (allowed_updates) - the same file the webhook's feedback
 * buttons are built from - so adding a kind of update in one place cannot leave Telegram filtering
 * it out in the other. v0.137.0 added "callback_query" (the 👍 / 👎 buttons); until this runs,
 * Telegram drops every button tap.
 *
 * Reads the token and the secret from the environment, or from .env.local when present. Prints the
 * bot's username, the URL, the allowed updates and Telegram's pending count - never the token or
 * the secret. --check reads the current registration without changing it.
 *
 * Base URL: TELEGRAM_WEBHOOK_BASE_URL, else production (https://lyra.vivacityai.com.au).
 */
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const envFile = new URL('.env.local', root);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
}

const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const base = (process.env.TELEGRAM_WEBHOOK_BASE_URL || 'https://lyra.vivacityai.com.au').replace(/\/$/, '');
const contract = JSON.parse(readFileSync(new URL('contracts/feedback/telegram-feedback.json', root), 'utf8'));
const allowedUpdates = contract.allowed_updates;
const flags = process.argv.slice(2);
const checkOnly = flags.includes('--check');
const menuOnly = flags.includes('--menu-only');
if (flags.length > 1 || (flags.length === 1 && !checkOnly && !menuOnly)) {
  console.error('Use --check, --menu-only or no flags.');
  process.exit(2);
}

if (!token) {
  console.error('[telegram-webhook] TELEGRAM_BOT_TOKEN is not set.');
  process.exit(2);
}

async function call(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(`${method} failed: HTTP ${res.status} ${String(data.description || '').slice(0, 120)}`);
  return data.result;
}

try {
  const me = await call('getMe');
  if (menuOnly && me.username?.toLowerCase() !== process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '').toLowerCase()) {
    throw new Error('Bot username does not match TELEGRAM_BOT_USERNAME. No changes made.');
  }
  if (!checkOnly && !menuOnly) {
    if (!secret) {
      console.error('[telegram-webhook] TELEGRAM_WEBHOOK_SECRET is not set - refusing to register a webhook anyone could post to.');
      process.exit(2);
    }
    await call('setWebhook', { url: `${base}/api/webhooks/telegram`, secret_token: secret, allowed_updates: allowedUpdates });
  }
  const info = await call('getWebhookInfo');
  if (!info.url) {
    console.error('[telegram-webhook] NO WEBHOOK is registered - run without --check to register it.');
    process.exit(1);
  }
  // No allowed_updates on the registration means Telegram's default set, which includes both kinds.
  const missing = info.allowed_updates ? allowedUpdates.filter((kind) => !info.allowed_updates.includes(kind)) : [];
  console.log(`[telegram-webhook] @${me.username} -> ${info.url || '(no webhook)'}`);
  console.log(`[telegram-webhook] allowed updates: ${(info.allowed_updates || []).join(', ') || '(all)'}; pending: ${info.pending_update_count ?? 0}`);
  if (info.last_error_message) console.log(`[telegram-webhook] last error: ${String(info.last_error_message).slice(0, 160)}`);
  if (missing.length) {
    console.error(`[telegram-webhook] MISSING: ${missing.join(', ')} - run without --check to register them.`);
    process.exit(1);
  }
  if (!checkOnly) {
    if (info.url !== `${base}/api/webhooks/telegram`) throw new Error('Unexpected webhook URL. Menu left unchanged.');
    // The menu every private chat starts with. Circle members and owners get their own when they join or send /help.
    const { commands } = JSON.parse(readFileSync(new URL('contracts/telegram/commands.json', root), 'utf8'));
    const menu = commands.filter((row) => row.menus?.includes('default')).map((row) => ({ command: row.name, description: row.description }));
    await call('setMyCommands', { commands: menu, scope: { type: 'all_private_chats' } });
    console.log(`[telegram-webhook] menu: ${menu.map((row) => `/${row.command}`).join(' ')}`);
    const active = await call('getMyCommands', { scope: { type: 'all_private_chats' } });
    if (!Array.isArray(active) || active.length !== menu.length || menu.some((row, i) =>
      row.command !== active[i]?.command || row.description !== active[i]?.description)) {
      throw new Error('Private menu did not match after registration.');
    }
  }
} catch (err) {
  console.error(`[telegram-webhook] ${err instanceof Error ? err.message.replaceAll(token, '[token]') : 'failed'}`);
  process.exit(1);
}
