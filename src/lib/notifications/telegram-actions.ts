/**
 * The buttons every scheduled message carries - Why?, Mute a name, Less like this, Open in Lyra -
 * for messages to a connected account and from the workers. Callback data is `act:<what>[:<name>]`,
 * parsed against a closed list. Nothing here reaches a model, and every write is scoped to the
 * account this chat is connected to.
 */
import contract from '../../../contracts/feedback/telegram-feedback.json';
import { pairedUserForChat } from '@/lib/notifications/telegram-pairing';
import { accountAnswer, mutedNames, unmuteName } from '@/lib/notifications/telegram-account-replies';
import { recordMuted } from '@/lib/messaging/log';
import { saveGoalMessage } from '@/lib/preferences/goal-message';
import { saveMarketReads } from '@/lib/preferences/market-reads';
import type { SupabaseLike } from '@/lib/subscribe-store';

type Button = { text: string; callback_data?: string; url?: string };
export type ActionKeyboard = { inline_keyboard: Button[][] };

export type Action = { what: 'why' | 'mute' | 'less' | 'nodaily' | 'noweekly' | 'noreads' | 'nogoal' | 'goalon' } | { what: 'x' | 'u'; symbol: string };

const PREFIX = contract.action_prefix;
const SYMBOL_RE = /^[A-Z0-9][A-Z0-9.-]{0,11}$/;
const MUTE_CHOICES = 12;

const PLAIN = ['why', 'mute', 'less', 'nodaily', 'noweekly', 'noreads', 'nogoal', 'goalon'] as const;

export function parseActionData(data: string | undefined | null): Action | null {
  const [prefix, what, symbol, extra] = (data ?? '').split(':');
  if (prefix !== PREFIX || extra !== undefined) return null;
  if (what === 'x' || what === 'u') return symbol && SYMBOL_RE.test(symbol) ? { what, symbol } : null;
  const plain = PLAIN.find((known) => known === what);
  return symbol === undefined && plain ? { what: plain } : null;
}

/** For a message to a connected account. Telegram takes only an https link on a button. */
export function actionKeyboard(openUrl: string | null, openLabel?: string): ActionKeyboard {
  const { why, mute, less, open } = contract.actions;
  const last: Button[] = [{ text: less, callback_data: `${PREFIX}:less` }];
  if (openUrl?.startsWith('https://')) last.push({ text: openLabel ?? open, url: openUrl });
  return { inline_keyboard: [[{ text: why, callback_data: `${PREFIX}:why` }, { text: mute, callback_data: `${PREFIX}:mute` }], last] };
}

/** One button that opens a page, under a short message about one thing. Null when there is no https address to open. */
export function openKeyboard(label: string, openUrl: string | null): ActionKeyboard | null {
  return openUrl?.startsWith('https://') ? { inline_keyboard: [[{ text: label, url: openUrl }]] } : null;
}

/** Under every morning and evening read: one tap turns them off. */
export function readsStopRow(): Button[] {
  return [{ text: contract.actions.stop_reads, callback_data: `${PREFIX}:noreads` }];
}

/** Under every goal message: one tap turns it off. The answer carries the way back. */
export function goalStopRow(): Button[] {
  return [{ text: contract.actions.stop_goal, callback_data: `${PREFIX}:nogoal` }];
}

export interface ActionReply {
  text: string;
  keyboard?: ActionKeyboard;
}

export async function runAction(action: Action, ctx: { client: SupabaseLike | null; chatId: string; base: string; now: Date }): Promise<ActionReply> {
  let unreadable = false;
  const userId = ctx.client ? await pairedUserForChat(ctx.client, ctx.chatId, () => (unreadable = true)) : null;
  if (unreadable) return { text: 'Your account could not be read - try again in a minute.' };
  if (!ctx.client || !userId) {
    if (action.what === 'why') return { text: 'This chat asked for these messages from Lyra. Reply STOP to end them.' };
    if (action.what === 'less') return { text: 'Reply STOP to end these messages, or /feedback with what to change.' };
    // A name is muted with the alerts bell beside it on the watchlist (BookAlerts), which needs an account.
    return { text: `Muting a name needs a connected Lyra account.\nEach name on your watchlist has an alerts bell: ${ctx.base}/watchlist` };
  }
  const client = ctx.client;
  switch (action.what) {
    case 'why':
      return { text: await accountAnswer('why', '', { client, userId, base: ctx.base, now: ctx.now }) };
    case 'mute': {
      const { data, error } = await client.from('watchlist_items').select('symbol').eq('user_id', userId).eq('is_active', true);
      if (error) return { text: 'Your watchlist could not be read - try again in a minute.' };
      const symbols = [...new Set(((data as { symbol: string }[] | null) ?? []).map((row) => row.symbol).filter((symbol) => SYMBOL_RE.test(symbol)))].slice(0, MUTE_CHOICES);
      if (!symbols.length) return { text: `There is no name on your watchlist to mute: ${ctx.base}/watchlist` };
      const rows: Button[][] = [];
      for (let i = 0; i < symbols.length; i += 4) rows.push(symbols.slice(i, i + 4).map((symbol) => ({ text: symbol, callback_data: `${PREFIX}:x:${symbol}` })));
      return { text: 'Which name should stop sending you alerts?', keyboard: { inline_keyboard: rows } };
    }
    case 'x': {
      // A failed read writes nothing: the one name would replace every mute already saved.
      const earlier = await mutedNames({ client, userId, base: ctx.base, now: ctx.now });
      if (!earlier) return { text: 'That could not be saved - try again in a minute.' };
      const muted = [...new Set([...earlier, action.symbol])];
      const { error } = await client.from('user_alert_preferences').upsert({ user_id: userId, muted_symbols: muted, updated_at: ctx.now.toISOString() }, { onConflict: 'user_id' });
      if (error) return { text: 'That could not be saved - try again in a minute.' };
      await recordMuted(client, userId, 'telegram', action.symbol);
      return {
        text: `Alerts about ${action.symbol} are muted. /muted lists your muted names.`,
        keyboard: { inline_keyboard: [[{ text: 'Undo', callback_data: `${PREFIX}:u:${action.symbol}` }]] },
      };
    }
    case 'u':
      return { text: await unmuteName({ client, userId, base: ctx.base, now: ctx.now }, action.symbol) };
    case 'less':
      return {
        text: 'Which should stop? The daily summary includes the evening AI briefing. You can turn either back on in Lyra.',
        keyboard: { inline_keyboard: [[{ text: 'Daily summary', callback_data: `${PREFIX}:nodaily` }, { text: 'Weekly report', callback_data: `${PREFIX}:noweekly` }], [{ text: 'Morning and evening read', callback_data: `${PREFIX}:noreads` }]] },
      };
    case 'noreads': {
      const saved = await saveMarketReads(client, userId, { on: false });
      if (saved) await recordMuted(client, userId, 'telegram', 'market_read');
      return { text: saved ? `The morning and evening reads are off.\nTurn them back on here: ${ctx.base}/account/notifications` : 'That could not be saved - try again in a minute.' };
    }
    case 'nogoal':
    case 'goalon': {
      const on = action.what === 'goalon';
      if (!(await saveGoalMessage(client, userId, on))) return { text: 'That could not be saved - try again in a minute.' };
      if (on) return { text: 'The daily goal message is back on.' };
      await recordMuted(client, userId, 'telegram', 'goal_message');
      return { text: 'The daily goal message is off.\nYour goal is still saved.', keyboard: { inline_keyboard: [[{ text: 'Turn it back on', callback_data: `${PREFIX}:goalon` }]] } };
    }
    case 'nodaily':
    case 'noweekly': {
      const column = action.what === 'nodaily' ? 'digest_enabled' : 'weekly_digest_enabled';
      const { error } = await client.from('user_alert_preferences').upsert({ user_id: userId, [column]: false, updated_at: ctx.now.toISOString() }, { onConflict: 'user_id' });
      if (!error) await recordMuted(client, userId, 'telegram', action.what === 'nodaily' ? 'daily_digest' : 'weekly_report');
      return { text: error ? 'That could not be saved - try again in a minute.' : action.what === 'nodaily' ? 'The daily summary and the evening AI briefing are off.' : 'The weekly report is off.' };
    }
  }
}
