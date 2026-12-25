/**
 * "Tell me if NVDA drops below $150", read by code before any model is asked.
 *
 * Lyra already checks one price level per watched name at each hourly close, and tells the reader when
 * a close crosses it (reader_level_decisions in the worker). This turns the sentence into that level,
 * offered on the confirm card: nothing is saved until the reader confirms.
 *
 * Only a sentence that is nothing but the request, with one name and one price, counts. A percent, a
 * score, a question or two names is left to the paths that already answer it. Nothing is guessed: a name
 * Lyra cannot tell, one it does not scan, or a price in another currency gets a plain no, never a level
 * that would sit there unchecked.
 */
import { LEVEL_HELD } from '@/lib/alert-status';
import { addedSymbol } from '@/lib/ai/add-request';
import { moneyNamed } from '@/lib/money-named';
import { tradeCurrency } from '@/lib/symbols';
import { WATCHLIST_ALERTS_SENT } from '@/lib/notifications/watchlist-sending';

export interface AlertRequest {
  /** The name, in the reader's words. */
  said: string;
  capitals: boolean;
  level: number;
  /** Which way they said it would cross, when they said it. */
  side: 'below' | 'above' | null;
  /** Only when they named one: a bare $ is the share's own currency. */
  currency: 'USD' | 'AUD' | null;
}

export interface LevelOffer {
  type: 'set_level';
  symbol: string;
  level: number;
  /** The watch row to change, and the level it has now. Absent for a name not watched yet. */
  watch?: { id: string; level: number | null };
  /** The level is saved, but the reader's settings send no alert at it, so the card never calls it one. */
  silent?: true;
}

const POLITE = String.raw`(?:(?:please|pls|hey|hi|ok|okay|lyra)[,!]?\s+)*`;
const ASKING = String.raw`(?:(?:can|could|will|would)\s+you\s+(?:please\s+)?|i(?:'d|\s+would)\s+like\s+you\s+to\s+|i\s+want\s+you\s+to\s+)?`;
const TELL = String.raw`(tell|alert|notify|ping|message|warn|text|remind)\s+me|let\s+me\s+know`;
const WHEN = String.raw`(?:if|when|once|whenever|as\s+soon\s+as|the\s+moment)`;
const NAME = String.raw`(.{1,40}?)(?:'s)?(?:\s+(?:the\s+)?(?:share\s+price|stock\s+price|price|stock|shares?))?`;
const DOWN = String.raw`drops?|falls?|dips?|slips?|sinks?`;
const UP = String.raw`rises?|climbs?|jumps?|gains?`;
const EITHER = String.raw`goes|go|gets|get|moves?|trades?|closes?|is|are|hits?|reach(?:es)?|touch(?:es)?|cross(?:es)?|pass(?:es)?|breaks?`;
const WAY = String.raw`(?:\s+(?:back|down|up)){0,2}(?:\s+(below|under|beneath|less\s+than|lower\s+than|above|over|past|more\s+than|higher\s+than|to|at|through))?`;
const PRICE = String.raw`(US\$|A\$|AU\$|\$|USD\s*|AUD\s*)?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)\s*(USD|AUD|US\s+dollars?|Australian\s+dollars?|dollars?|bucks)?`;
const TAIL = String.raw`(?:\s+(?:please|for\s+me))*`;

/** "Tell me if NVDA drops below $150" */
const TELL_ME = new RegExp(`^${POLITE}${ASKING}(?:${TELL})\\s+(${WHEN})\\s+${NAME}\\s+(${DOWN}|${UP}|${EITHER})${WAY}\\s+${PRICE}${TAIL}$`, 'i');
/** "set an alert", "I want a price alert", or the bare words "price alert". */
const AN_ALERT = String.raw`(?:(?:set|add|create|make|put)\s+(?:up\s+)?(?:an?\s+|the\s+|my\s+)?(?:price\s+)?(?:alert|alarm|level)|(?:i\s+want|i(?:'d|\s+would)\s+like|give\s+me)\s+an?\s+(?:price\s+)?(?:alert|alarm)|(?:an?\s+)?(?:price\s+)?(?:alert|alarm))`;
const ALERT_ME = String.raw`(?:${AN_ALERT}|(?:alert|notify|warn)\s+me)`;
/** Which side of the price, when the price comes before the name. A bare number names no crossing. */
const SIDE = String.raw`\s+(below|under|beneath|less\s+than|lower\s+than|above|over|past|more\s+than|higher\s+than|at)`;

/** "Set an alert on NVDA below $150", "Alert me on NVDA at 150", "Price alert for NVDA at 150" */
const SET_ONE = new RegExp(
  `^${POLITE}${ASKING}${ALERT_ME}\\s+(?:on|for|about)\\s+${NAME}(?:\\s+${WHEN}\\s+it)?(?:\\s+(${DOWN}|${UP}|${EITHER}))?${WAY}\\s+${PRICE}${TAIL}$`,
  'i',
);
/** "Set an alert for when NVDA drops below $150", "Set an alert if NVDA is above 150" */
const SET_WHEN = new RegExp(`^${POLITE}${ASKING}${AN_ALERT}(?:\\s+for)?\\s+(${WHEN})\\s+${NAME}\\s+(${DOWN}|${UP}|${EITHER})${WAY}\\s+${PRICE}${TAIL}$`, 'i');
/** "Set a price alert at 150 for NVDA": the price first, then the name. */
const PRICE_FIRST = new RegExp(`^${POLITE}${ASKING}${ALERT_ME}${SIDE}\\s+${PRICE}\\s+(?:on|for)\\s+${NAME}${TAIL}$`, 'i');

const starts = (words: string, said: string | undefined) => Boolean(said && new RegExp(`^(?:${words})$`, 'i').test(said));

function sideOf(move: string | undefined, way: string | undefined): AlertRequest['side'] {
  const word = way?.toLowerCase().replace(/\s+/g, ' ');
  if (word && /^(?:below|under|beneath|less than|lower than)$/.test(word)) return 'below';
  if (word && /^(?:above|over|past|more than|higher than)$/.test(word)) return 'above';
  return starts(DOWN, move) ? 'below' : starts(UP, move) ? 'above' : null;
}

export function alertRequest(message: string): AlertRequest | null {
  const asked = message.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().replace(/[\s.!?]+$/, '');
  const told = TELL_ME.exec(asked);
  // "for when NVDA drops" is tried before "for NVDA", or the name would be read as "when NVDA".
  const timed = told ? null : SET_WHEN.exec(asked);
  const set = told || timed ? null : SET_ONE.exec(asked);
  const first = told || timed || set ? null : PRICE_FIRST.exec(asked);
  let name: string, move: string | undefined, way: string | undefined, before: string | undefined, digits: string, after: string | undefined;
  if (told) {
    const [, verb, when] = told;
    [name, move, way, before, digits, after] = told.slice(3) as [string, string, string, string, string, string];
    // "Tell me if NVDA is above $150" and "Let me know if..." ask how it stands now, as much as for an alert.
    if ((!verb || /^tell$/i.test(verb)) && /^if$/i.test(when) && /^(?:is|are|trades?)$/i.test(move)) return null;
  } else if (timed) {
    [name, move, way, before, digits, after] = timed.slice(2) as [string, string, string, string, string, string];
  } else if (set) {
    [name, move, way, before, digits, after] = set.slice(1) as [string, string, string, string, string, string];
    // "Put an alert on NVDA 150" names no crossing; "at", "below" or a verb is what makes the number a level.
    if (!move && !way) return null;
  } else if (first) {
    [way, before, digits, after, name] = first.slice(1) as [string, string, string, string, string];
    // The name ends the sentence here, so more words after it would be read as part of it; a score is not a price.
    if (name.split(' ').length > 4 || /\b(?:score|rsi|macd)\b/i.test(name)) return null;
  } else return null;
  const level = Number(digits.replace(/,/g, ''));
  const said = name.replace(/^(?:the|my)\s+/i, '').trim();
  if (!said || !Number.isFinite(level) || level <= 0) return null;
  const unit = `${before ?? ''} ${after ?? ''}`.toUpperCase();
  return {
    said,
    capitals: said === said.toUpperCase() && asked !== asked.toUpperCase(),
    level,
    side: sideOf(move, way),
    currency: /AU|A\$/.test(unit) ? 'AUD' : /US/.test(unit) ? 'USD' : null,
  };
}

export interface AlertReader {
  /** Signed out on a site with accounts. */
  guest: boolean;
  /** No accounts here at all: nothing can be sent. */
  solo: boolean;
  names: readonly { symbol: string; name?: string | null }[];
  /** What the scan read, with its last price; null when the account could not be read. */
  scanned: ReadonlyMap<string, number> | null;
  watching: readonly { id?: string; symbol: string; targetBuyZone: number | null; levelUnchecked?: boolean; levelNote?: string }[];
  /** Why the reader's settings send no alert at a level (LEVEL_HELD), when they do not. */
  held?: string;
  /** The names whose alerts the reader turned off. */
  off?: readonly string[];
}

export interface AlertReply {
  text: string;
  symbol: string | null;
  offer: LevelOffer | null;
  link?: { href: string; label: string };
}

const WATCHLIST = { href: '/watchlist', label: 'Open your watchlist' };
const SETTINGS = { href: '/account/notifications', label: 'Open alert settings' };

export function alertReply(request: AlertRequest, reader: AlertReader): AlertReply {
  const none = (lines: string[], symbol: string | null = null, link?: AlertReply['link']): AlertReply => ({ text: [...lines, 'Nothing was set.'].join('\n'), symbol, offer: null, ...(link ? { link } : {}) });
  if (reader.guest) return none(['Sign in to set a price alert.'], null, { href: '/auth/login', label: 'Sign in' });
  if (reader.solo) return none(['Lyra cannot send alerts without an account.', 'You can still save a price level on your watchlist.'], null, WATCHLIST);
  if (!reader.scanned) return none(['Lyra could not read your account just now.', 'Try again in a minute.']);

  const find = (said: string) => addedSymbol({ type: 'add_watchlist', said, namesList: false, capitals: request.capitals }, reader.names);
  // "CBA" is the ASX share only when no US name on the lists is written that way.
  const symbol = find(request.said) ?? find(`${request.said}.AX`);
  if (!symbol) return none([`I could not tell which share you mean by "${request.said}".`, 'Try its ticker, like "Tell me if NVDA drops below $150".']);

  const nameOff = !reader.held && reader.off?.includes(symbol) === true;
  const held = nameOff ? LEVEL_HELD.name : reader.held;
  // One name is turned back on at its bell on Watchlist; everything else is on the settings page.
  const link = nameOff ? WATCHLIST : SETTINGS;
  const price = reader.scanned.get(symbol);
  if (price === undefined) return none([`Lyra does not scan ${symbol} yet, and it checks price levels only on names it scans.`], symbol);
  const currency = tradeCurrency(symbol);
  if (request.currency && request.currency !== currency) return none([`${symbol} does not trade in ${request.currency}.`, `Give the level in ${/^[A-Z]{3}$/.test(currency) ? currency : 'its own currency'}.`], symbol);

  const watched = reader.watching.find((row) => row.symbol === symbol);
  const level = moneyNamed(request.level, currency);
  // A share split touched the level, so what is saved is not what is shown: that is settled on the watchlist.
  if (watched && (watched.levelUnchecked || watched.levelNote || !watched.id)) return none([`Your ${symbol} level needs a look on your watchlist first.`], symbol, WATCHLIST);
  if (watched?.targetBuyZone === request.level) return { text: held ? `Your ${symbol} level is already set at ${level}.\n${held}` : `Your ${symbol} alert is already set at ${level}.`, symbol, offer: null, link };

  const lines = held
    ? [`I can save a price level on ${symbol} at ${level}.`, held]
    : [`I can set a price alert on ${symbol} at ${level}.`, 'Lyra checks each hourly close and tells you when one crosses it, up or down.'];
  const past = price > 0 && (request.side === 'below' ? price < request.level : request.side === 'above' ? price > request.level : false);
  if (past) lines.push(`It is already ${request.side} that, at ${moneyNamed(price, currency)}${held ? '' : ', so you would hear when it next crosses'}.`);
  else if (price > 0) lines.push(`It was ${moneyNamed(price, currency)} at the last check.`);
  if (!watched) lines.push(`This also adds ${symbol} to your watchlist${WATCHLIST_ALERTS_SENT ? ', with its usual move alerts' : ''}.`);
  else if (watched.targetBuyZone) lines.push(`It replaces the ${moneyNamed(watched.targetBuyZone, currency)} level you set.`);
  lines.push('Confirm below and it is done - you can undo it.');
  return {
    text: lines.join('\n'),
    symbol,
    offer: { type: 'set_level', symbol, level: request.level, ...(watched?.id ? { watch: { id: watched.id, level: watched.targetBuyZone } } : {}), ...(held ? { silent: true as const } : {}) },
    link,
  };
}
