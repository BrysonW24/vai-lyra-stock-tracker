/**
 * /why, /level, /goal, /week and /when for a chat paired to an account. Each answer is read straight
 * from the reader's own rows: no model, no advice. The client is the service role, so every query
 * here is scoped to the paired user id.
 */
import type { SupabaseLike } from '@/lib/subscribe-store';
import { LEVEL_HELD, levelHold, type LevelHold } from '@/lib/alert-status';
import { BRIEFINGS_ONLY } from './briefing-mode';
import { RESEARCH_SUFFIX } from './templates';
import { DEFAULT_NOTIFICATION_PREFERENCES } from './types';

export type AccountQuestion = 'why' | 'level' | 'goal' | 'week' | 'when' | 'muted' | 'unmute';

export interface AccountContext {
  client: SupabaseLike;
  userId: string;
  base: string;
  now: Date;
}

const money = (value: number) => `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const number = (value: unknown): number | null => {
  const parsed = Number(value);
  return value !== null && value !== undefined && Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

/** Null when the read failed, so settings that could not be seen are never described as not set. */
async function preferences(ctx: Pick<AccountContext, 'client' | 'userId'>): Promise<Record<string, unknown> | null> {
  const { data, error } = await ctx.client.from('user_alert_preferences').select('*').eq('user_id', ctx.userId).maybeSingle();
  return error ? null : ((data as Record<string, unknown> | null) ?? {});
}

/** Why a level this account sets sends no alert, or null when one is sent. */
const held = (prefs: Record<string, unknown>, now: Date): LevelHold | null => levelHold(prefs, DEFAULT_NOTIFICATION_PREFERENCES, now.getTime());

/** For a chat that has just connected. A read that failed is null: the usual message, as before. */
export async function levelHeldFor(ctx: Pick<AccountContext, 'client' | 'userId' | 'now'>): Promise<LevelHold | null> {
  const prefs = await preferences(ctx).catch(() => null);
  return prefs && held(prefs, ctx.now);
}

/** Kept word for word: it protects someone who was sent a real connect link and tapped it. */
export const CONNECT_SAFETY_LINE = 'If you did not just tap Connect Telegram in your own Lyra account, reply STOP now.';

export interface ConnectedReply {
  /** HTML. Every line is fixed text, so nothing in it needs escaping. */
  text: string;
  keyboard?: { inline_keyboard: Array<Array<{ text: string; url: string }>> };
}

/**
 * What a chat is told the moment it is connected to an account, in the approved short shape: what will
 * arrive, that the account can download and delete what is held, and the safety line as the last words
 * before the research line. `reads` is whether morning and evening reads are switched on for accounts.
 * `hold` is why this account is sent no alert at a level, so the message never promises one.
 */
export function connectedReply(base: string, reads: boolean, hold: LevelHold | null = null): ConnectedReply {
  const button = base.startsWith('https://');
  const text = [
    '<b>Telegram is connected ✅</b>',
    '',
    hold ? LEVEL_HELD[hold] : reads ? 'A morning and an evening read arrive at your message times, with alerts on your names.' : 'You get a message when a price crosses a level you set.',
    'Summaries follow your settings.',
    // With no button to carry it, the way to the settings is said in words.
    ...(button ? [] : ['Choose your alerts under Account > Notifications.']),
    'Your account can download and delete what Lyra holds under this chat.',
    CONNECT_SAFETY_LINE,
    `<i>${RESEARCH_SUFFIX}</i>`,
  ].join('\n');
  return { text, keyboard: button ? { inline_keyboard: [[{ text: 'Choose your alerts', url: `${base}/account/notifications` }]] } : undefined };
}

const UNREAD_SETTINGS = 'Your settings could not be read - try again in a minute.';
/** For a typed command: a read that failed is never "not connected" or "nothing there". */
export const UNREAD_ACCOUNT = 'Your account could not be read right now - try again in a minute.';

/** What the reader chose about single stocks, or why none are sent. */
function pingsLine(mode: string, hold: LevelHold | null, briefs: boolean): string {
  if (mode === 'muted') return 'Your alerts are muted.';
  if (hold === 'paused') return LEVEL_HELD[hold];
  if (briefs) return hold ? LEVEL_HELD[hold] : 'You get the daily reads, and single stocks reach you only when they cross a level you set.';
  if (mode === 'live' || mode === 'custom') return 'You chose alerts about single stocks as they happen.';
  if (mode === 'quiet') return `You chose quiet alerts: portfolio risk${hold ? ' and strong setups' : ', strong setups and your own levels'}.`;
  return hold ? LEVEL_HELD[hold] : 'You have not chosen an alert mode, so single stocks reach you only when they cross a level you set.';
}

async function why(ctx: AccountContext): Promise<string> {
  const prefs = await preferences(ctx);
  if (!prefs) return UNREAD_SETTINGS;
  const pings = pingsLine(String(prefs.alert_mode ?? ''), held(prefs, ctx.now), prefs.frequency === BRIEFINGS_ONLY);
  return `This chat is connected to your Lyra account. ${pings} Scheduled summaries follow your message times: ${ctx.base}/account/schedule`;
}

const SYMBOL_RE = /^[A-Z][A-Z0-9.-]{0,9}$/;

/** A level is only checked on names the scanner scores. Said wherever a level is promised. */
const ONLY_SCANNED = 'A level is only checked on names Lyra scans.';

/** Which of these Lyra scans, or null when that could not be read - then nothing is promised either way. */
async function scanned(ctx: AccountContext, symbols: string[]): Promise<Set<string> | null> {
  const { data, error } = await ctx.client.from('stock_tickers').select('symbol').in('symbol', symbols).eq('is_active', true).eq('scan_enabled', true);
  return error || !Array.isArray(data) ? null : new Set((data as { symbol: string }[]).map((row) => row.symbol));
}

async function level(ctx: AccountContext, args: string): Promise<string> {
  const [rawSymbol = '', rawPrice = ''] = args.trim().split(/\s+/);
  const symbol = rawSymbol.replace(/^\$/, '').toUpperCase();
  const list = () => ctx.client.from('watchlist_items').select('symbol, target_price').eq('user_id', ctx.userId).eq('is_active', true);

  if (!symbol) {
    const { data, error } = await list();
    if (error) return UNREAD_ACCOUNT;
    const set = ((data as { symbol: string; target_price: unknown }[] | null) ?? []).filter((row) => number(row.target_price));
    if (!set.length) return 'You have no levels set. Set one on a watched name with /level NVDA 120.';
    const checked = await scanned(ctx, set.map((row) => row.symbol));
    const lines = set.map((row) => `${row.symbol} ${money(number(row.target_price)!)}${checked && !checked.has(row.symbol) ? ' - saved, not yet checked' : ''}`);
    const prefs = await preferences(ctx);
    const hold = prefs && held(prefs, ctx.now);
    return ['Your levels:', ...lines, ...(hold ? [LEVEL_HELD[hold]] : []), ONLY_SCANNED, 'Change one with /level NVDA 120, or remove it with /level NVDA off.'].join('\n');
  }
  const off = rawPrice.toLowerCase() === 'off';
  const price = number(rawPrice.replace(/^\$/, '').replace(/,/g, ''));
  if (!SYMBOL_RE.test(symbol) || (!off && !price)) return 'Send it as /level NVDA 120, or /level NVDA off.';

  const now = new Date().toISOString();
  const change = (extra: Record<string, unknown>) =>
    ctx.client
      .from('watchlist_items')
      .update({ target_price: off ? null : price, updated_at: now, ...extra })
      .eq('user_id', ctx.userId)
      .eq('symbol', symbol)
      .eq('is_active', true)
      .select('symbol');
  // A level typed now is dated now, so a split before today never rescales it (board row 372).
  // Without migration 086 the column is absent: the save still works, undated as before.
  let { data, error } = await change({ target_price_set_at: off ? null : now });
  if (error) ({ data, error } = await change({}));
  if (error) return 'That level could not be saved - try again in a minute.';
  if (!(data as unknown[] | null)?.length) return `${symbol} is not on your watchlist. Add it first: ${ctx.base}/watchlist`;
  if (off) return `Your ${symbol} level is removed.`;
  const saved = `Saved: your ${symbol} level is ${money(price!)}.`;
  const checked = await scanned(ctx, [symbol]);
  if (checked?.has(symbol)) {
    // The promise is made only to an account that would be sent the alert, so never when its settings could not be read.
    const prefs = await preferences(ctx);
    if (!prefs) return `${saved} Lyra scans ${symbol}, but your alert settings could not be read just now, so it cannot say if an alert will be sent.`;
    if (prefs.alert_mode === 'muted' || prefs.mute_all === true) return `${saved} Lyra scans ${symbol}, but your alerts are muted, so it will not message you when an hourly close crosses it.`;
    const hold = held(prefs, ctx.now);
    if (hold) return `${saved} ${LEVEL_HELD[hold]}`;
    if ((prefs.muted_symbols as string[] | null | undefined)?.includes(symbol)) return `${saved} Alerts about ${symbol} are muted, so no alert will be sent. /unmute ${symbol} turns them on.`;
    return `${saved} Lyra scans ${symbol}, and tells you when an hourly close crosses it.`;
  }
  return checked ? `${saved} It is not checked yet: Lyra does not scan ${symbol}. ${ONLY_SCANNED}` : `${saved} ${ONLY_SCANNED}`;
}

async function goal(ctx: AccountContext): Promise<string> {
  const { data, error } = await ctx.client.from('operator_profiles').select('goal_target_amount').eq('user_id', ctx.userId).maybeSingle();
  if (error) return UNREAD_ACCOUNT;
  const target = number((data as { goal_target_amount?: unknown } | null)?.goal_target_amount);
  return target ? `The goal you set is ${money(target)}. Change it in Lyra: ${ctx.base}/?goal=1#goal` : `You have not set a money goal. You can add one in Lyra: ${ctx.base}/?goal=1#goal`;
}

async function week(ctx: AccountContext): Promise<string> {
  const since = new Date(ctx.now.getTime() - 7 * 86_400_000).toISOString();
  const { data, error } = await ctx.client.from('notification_events').select('body, dedupe_key, created_at').eq('user_id', ctx.userId).order('created_at', { ascending: false }).limit(200);
  if (error) return UNREAD_ACCOUNT;
  const crossed = ((data as { body: string; dedupe_key: string | null; created_at: string }[] | null) ?? []).filter((row) => row.created_at >= since && row.dedupe_key?.startsWith('reader_level:'));
  if (!crossed.length) return `In the last 7 days no crossing of a level you set was recorded. ${ONLY_SCANNED}`;
  return ['Levels you set that were crossed in the last 7 days:', ...crossed.slice(0, 8).map((row) => row.body), ...(crossed.length > 8 ? [`And ${crossed.length - 8} more in the app.`] : [])].join('\n');
}

async function when(ctx: AccountContext): Promise<string> {
  const prefs = await preferences(ctx);
  const { quietStart, quietEnd } = DEFAULT_NOTIFICATION_PREFERENCES;
  const quiet = !prefs ? 'Your quiet hours could not be read just now.' : prefs.quiet_hours_enabled === false ? 'Quiet hours are off.' : `Quiet hours: ${String(prefs.quiet_start ?? quietStart).slice(0, 5)} to ${String(prefs.quiet_end ?? quietEnd).slice(0, 5)}.`;
  const hold = prefs && held(prefs, ctx.now);
  return `A level you set is checked hourly while the US market is scanned, and only on names Lyra scans. ${hold ? `${LEVEL_HELD[hold]} ` : ''}Scheduled summaries follow the US close, at most two in a day. ${quiet}`;
}

/** The names this account muted. Null when the read failed, so an unknown list is never shown as empty. */
export async function mutedNames(ctx: AccountContext): Promise<string[] | null> {
  const { data, error } = await ctx.client.from('user_alert_preferences').select('muted_symbols').eq('user_id', ctx.userId).maybeSingle();
  return error ? null : ((data as { muted_symbols?: string[] | null } | null)?.muted_symbols ?? []);
}

async function muted(ctx: AccountContext): Promise<string> {
  const names = await mutedNames(ctx);
  if (!names) return 'Your muted names could not be read - try again in a minute.';
  if (!names.length) return 'You have no muted names.';
  return ['Alerts are muted for:', ...names.map((name) => `${name} - /unmute ${name}`)].join('\n');
}

export async function unmuteName(ctx: AccountContext, raw: string): Promise<string> {
  const symbol = raw.trim().replace(/^\$/, '').toUpperCase();
  const names = await mutedNames(ctx);
  if (!names) return 'That could not be saved - try again in a minute.';
  if (!names.includes(symbol)) return `${symbol.slice(0, 12)} is not muted. /muted lists the names that are.`;
  const { error } = await ctx.client
    .from('user_alert_preferences')
    .upsert({ user_id: ctx.userId, muted_symbols: names.filter((name) => name !== symbol), updated_at: ctx.now.toISOString() }, { onConflict: 'user_id' });
  return error ? 'That could not be saved - try again in a minute.' : `Alerts about ${symbol} are on again.`;
}

export async function accountAnswer(question: AccountQuestion, args: string, ctx: AccountContext): Promise<string> {
  switch (question) {
    case 'why':
      return why(ctx);
    case 'level':
      return level(ctx, args);
    case 'goal':
      return goal(ctx);
    case 'week':
      return week(ctx);
    case 'when':
      return when(ctx);
    case 'muted':
      return muted(ctx);
    case 'unmute':
      return unmuteName(ctx, args);
  }
}
