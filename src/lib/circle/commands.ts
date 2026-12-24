/**
 * What a circle member's message asks for - pure, no I/O.
 *
 * A message is either one of a closed set of commands or a question for the chat. Every string is
 * untrusted: commands are matched against a fixed table, tickers against a fixed shape, and free
 * text is handed to the chat as the reader's question - data, never instructions (the chat screens
 * it for injection before any model sees it).
 *
 * The /start deep links that bring someone in are `c<invite code>` (a friend) and `o<owner code>`
 * (the founder). The subscribe and pairing flows own `s` and `p` (src/lib/subscribe.ts) - the circle
 * hands every /start it does not own back to the webhook route, and a new deep-link flow must not
 * start with `c` or `o`.
 *
 * Stopping is not the circle's alone: the same bot sends the evening briefing to subscribers and
 * alerts to paired accounts, and every one of those messages says "Reply STOP". So STOP, /stop and
 * /unsubscribe are a `stop` - the circle pauses its reads AND the route ends the briefing and the
 * pairing - while /pause pauses the circle's reads only.
 */
import { isCheckInItem, type CheckInItem } from '@/lib/preferences/check-in';
import { asksForGuide, commandMap } from '@/lib/notifications/telegram-menu';
import { demoDashboardData } from '@/lib/demo-data';
import { SCANNED_NAMES } from '@/lib/sec/names';
import { QUOTE_SYMBOL_RE, YAHOO_SUFFIXES } from '@/lib/world/fetch';
import type { FeedbackKind } from '@/lib/preferences/requests';
import { MAX_HOLDINGS } from './store';

export const CIRCLE_START_PREFIX = { invite: 'c', owner: 'o' } as const;

export type CircleCommand =
  | { kind: 'help' }
  | { kind: 'world' }
  | { kind: 'why' }
  | { kind: 'when' }
  | { kind: 'read' }
  | { kind: 'me' }
  | { kind: 'topics' }
  | { kind: 'sizes' }
  | { kind: 'checkin' }
  | { kind: 'tickers'; text: string }
  | { kind: 'requests' }
  | { kind: 'hold'; symbols: string[]; rejected: string[] }
  | { kind: 'drop'; symbols: string[] }
  | { kind: 'forget' }
  | { kind: 'feedback'; text: string; about: FeedbackKind }
  | { kind: 'pause' }
  | { kind: 'stop' }
  | { kind: 'resume' }
  | { kind: 'leave' }
  | { kind: 'privacy' }
  | { kind: 'members' }
  | { kind: 'feedbacks' }
  | { kind: 'invite' }
  | { kind: 'announce'; text: string }
  | { kind: 'kick'; index: number | null; name: string | null }
  | { kind: 'demote'; index: number | null; name: string | null }
  | { kind: 'ask'; text: string }
  | { kind: 'unknown'; name: string };

const CIRCLE_COMMANDS = commandMap('circle') as ReadonlyMap<string, CircleCommand['kind']>;

/** Free text and feedback are kept to this many characters - a question, not an essay. */
export const MAX_TEXT_CHARS = 1_000;

/** "NVDA, cba.ax $TSLA 005930.KS" -> upper-cased, de-duplicated tickers, with the ones that are not tickers set aside. */
export function parseSymbols(text: string): { symbols: string[]; rejected: string[] } {
  const symbols: string[] = [];
  const rejected: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const token = raw.replace(/^\$/, '').trim().toUpperCase();
    if (!token) continue;
    if (QUOTE_SYMBOL_RE.test(token)) {
      if (!symbols.includes(token)) symbols.push(token);
    } else if (rejected.length < 5) rejected.push(raw.slice(0, 16));
  }
  return { symbols: symbols.slice(0, MAX_HOLDINGS), rejected };
}

/** Replies that mean "not now": sign-up moves on and nothing is saved. */
const SKIP_REPLIES = new Set(
  [
    'skip', 'later', 'maybe', 'maybe later', 'no', 'nope', 'nah', 'none', 'nothing', 'not now', 'not yet', 'no thanks', 'no thank you',
    'thanks', 'thank you', 'thx', 'ta', 'cheers', 'ok', 'okay', 'k', 'cool', 'sure', 'sounds good', 'idk', 'dunno', 'not sure', 'pass', 'next', 'done',
  ],
);
/** Tickers Lyra follows that are also everyday words: known only when typed in capitals or with a $. */
const WORD_TICKERS: ReadonlySet<string> = new Set(['AI', 'APP', 'ARM', 'MAR', 'NOW', 'NET', 'ON', 'P', 'PATH', 'S', 'SERV', 'SHOP', 'SNOW', 'TEAM', 'XYZ']);
const KNOWN_TICKERS: ReadonlySet<string> = new Set([...SCANNED_NAMES.map(([symbol]) => symbol), ...demoDashboardData.tickers.map((ticker) => ticker.symbol)]);
/** Words that open a question, which the chat answers as before. */
const ASKING = /^(how|what|why|when|where|which|who|is|are|can|could|does|do|did|should|will|would|tell|show)\b/i;
/** Short words that, typed in capitals beside a number ("AT 5"), are still words. */
const SMALL_WORDS: ReadonlySet<string> = new Set('A AM AN AND AT BE BY DO FOR GO IF IN IS IT ME MY NO OF OK ON OR SO TO UP US WE'.split(' '));
/** Allowed beside a list: "100 NVDA and 20 shares CBA.AX". */
const FILLER: ReadonlySet<string> = new Set(['i', 'hold', 'have', 'own', 'and', '&', 'x', 'shares', 'share', 'units', 'of', '@']);
const QUANTITY = /^(x?\d[\d,]*(\.\d+)?x?)$/i;

export type NamesReply = { kind: 'names'; symbols: string[] } | { kind: 'skip' } | { kind: 'unknown'; words: string[] };

/**
 * A reply to "which names do you hold?", read by code only. A ticker is saved when Lyra knows it, it
 * carries a $ or a real exchange suffix, or it is typed in capitals beside a quantity - never because
 * a word is shaped like one. Null is a question or a sentence, which the chat answers as before.
 */
export function readNamesReply(text: string): NamesReply | null {
  if (text.includes('?')) return null;
  const phrase = text.toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (SKIP_REPLIES.has(phrase) && !text.includes('$')) return { kind: 'skip' };

  const tokens = text.split(/[\s,;]+/).map((raw) => raw.replace(/[.!:'"]+$/, '')).filter(Boolean);
  const symbols: string[] = [];
  const words: string[] = [];
  // "20 shares WXYZ" puts a quantity beside WXYZ, so the filler words are taken out first.
  tokens.filter((token) => !FILLER.has(token.toLowerCase())).forEach((token, index, kept) => {
    if (QUANTITY.test(token)) return;
    const dollar = token.startsWith('$');
    const typed = token.replace(/^\$/, '');
    const upper = typed.toUpperCase();
    const suffix = /^[A-Z0-9]{1,8}\.([A-Z]{1,3})$/.exec(upper)?.[1];
    const known = KNOWN_TICKERS.has(upper) && (typed === upper || !WORD_TICKERS.has(upper));
    const besideQuantity = typed === upper && /^[A-Z]{1,6}$/.test(upper) && !SMALL_WORDS.has(upper) && [kept[index - 1], kept[index + 1]].some((near) => near !== undefined && QUANTITY.test(near));
    if (QUOTE_SYMBOL_RE.test(upper) && (dollar || known || besideQuantity || (suffix !== undefined && YAHOO_SUFFIXES.has(suffix)))) {
      if (!symbols.includes(upper)) symbols.push(upper);
    } else if (words.length < 5) words.push(typed.slice(0, 16));
  });
  if (symbols.length && !words.length) return { kind: 'names', symbols: symbols.slice(0, MAX_HOLDINGS) };
  // A question or a longer sentence is the chat's; a short reply Lyra cannot read is asked about.
  if (ASKING.test(text.trim()) || (!symbols.length && tokens.length > 4)) return null;
  return words.length ? { kind: 'unknown', words } : null;
}

/** The bare words people use to stop messages - the same `stop` as /stop. */
const STOP_WORDS = new Set(['STOP', 'UNSUBSCRIBE', 'CANCEL']);

export function parseCircleMessage(text: string): CircleCommand {
  const trimmed = text.trim().slice(0, MAX_TEXT_CHARS);
  if (asksForGuide(trimmed) || trimmed === '/') return { kind: 'help' };
  if (!trimmed.startsWith('/')) {
    if (STOP_WORDS.has(trimmed.replace(/[\s.!]+$/u, '').toUpperCase())) return { kind: 'stop' };
    return { kind: 'ask', text: trimmed };
  }
  const [head = '', ...rest] = trimmed.slice(1).split(/\s+/);
  const name = (head.split('@')[0] ?? '').toLowerCase();
  const args = rest.join(' ').trim();
  // `/start` with no code is the circle's help; a /start link is read by circleStartFlow.
  const kind = name === 'start' ? 'help' : CIRCLE_COMMANDS.get(name);
  switch (kind) {
    case undefined:
      return { kind: 'unknown', name: name.slice(0, 32) };
    case 'hold': {
      const { symbols, rejected } = parseSymbols(args);
      return { kind, symbols, rejected };
    }
    case 'drop':
      return { kind, symbols: parseSymbols(args).symbols };
    case 'feedback':
      return { kind, text: args, about: name === 'idea' || name === 'bug' || name === 'praise' ? name : 'other' };
    case 'tickers':
    case 'announce':
      return { kind, text: args };
    case 'kick':
    case 'demote': {
      // The number from /members, or a first name (matched in full, ignoring case).
      const index = /^\d{1,3}$/.test(args) ? Number(args) : null;
      const who = index === null && args ? args.slice(0, 64) : null;
      return { kind, index, name: who };
    }
    case 'ask':
      return args ? { kind, text: args } : { kind: 'help' };
    default:
      return { kind } as CircleCommand;
  }
}

/** A /start argument for the circle: which flow, and the code it carries (bounded, never logged). */
export function circleStartFlow(args: string): { flow: 'invite' | 'owner'; code: string } | null {
  const value = args.trim();
  if (value.length < 2 || value.length > 64) return null;
  if (value[0] === CIRCLE_START_PREFIX.invite) return { flow: 'invite', code: value.slice(1) };
  if (value[0] === CIRCLE_START_PREFIX.owner) return { flow: 'owner', code: value.slice(1) };
  return null;
}

// --- button data: `cl:` + a closed grammar, at most 64 bytes ---------------------------------

export type CircleTap =
  | { kind: 'topic'; topic: string }
  | { kind: 'topics_done' }
  | { kind: 'all_commands' }
  | { kind: 'size'; tier: string }
  | { kind: 'sizes_done' }
  | { kind: 'setup_skip_names' }
  | { kind: 'setup_reads'; which: 'b' | 'm' | 'e' }
  | { kind: 'setup_ok' }
  | { kind: 'setup_change' }
  | { kind: 'noticed_answer'; symbol: string; add: boolean }
  | { kind: 'noticed_clear' }
  | { kind: 'check_in_tick'; item: CheckInItem }
  | { kind: 'check_in_done' }
  | { kind: 'fewer_cues' }
  | { kind: 'learning'; on: boolean }
  | { kind: 'why_this'; readId: string }
  | { kind: 'mute_menu'; readId: string }
  | { kind: 'mute_name'; readId: string; symbol: string }
  | { kind: 'rate'; readId: string; rating: 'u' | 'd' }
  | { kind: 'why'; readId: string; reason: string }
  | { kind: 'noted'; readId: string | null }
  | { kind: 'ask_again' };

const READ_ID_RE = /^[me]\d{8}$/;
const REASONS = new Set(['long', 'short', 'late', 'wrong', 'more', 'other']);

export function parseCircleTap(data: string | undefined): CircleTap | null {
  if (!data || !data.startsWith('cl:') || data.length > 64) return null;
  const parts = data.split(':');
  if (parts[1] === 't' && parts[2] && /^[a-z_]{2,16}$/.test(parts[2])) return { kind: 'topic', topic: parts[2] };
  if (parts[1] === 'td' && parts.length === 2) return { kind: 'topics_done' };
  if (parts[1] === 'hc' && parts.length === 2) return { kind: 'all_commands' };
  if (parts[1] === 'c' && parts[2] && /^[a-z]{2,8}$/.test(parts[2])) return { kind: 'size', tier: parts[2] };
  if (parts[1] === 'cd' && parts.length === 2) return { kind: 'sizes_done' };
  if (parts[1] === 'sn' && parts.length === 2) return { kind: 'setup_skip_names' };
  if (parts[1] === 'sr' && (parts[2] === 'b' || parts[2] === 'm' || parts[2] === 'e')) return { kind: 'setup_reads', which: parts[2] };
  if (parts[1] === 'ok' && parts.length === 2) return { kind: 'setup_ok' };
  if (parts[1] === 'ch' && parts.length === 2) return { kind: 'setup_change' };
  if ((parts[1] === 'ly' || parts[1] === 'ln') && parts[2] && QUOTE_SYMBOL_RE.test(parts[2])) return { kind: 'noticed_answer', symbol: parts[2], add: parts[1] === 'ly' };
  if (parts[1] === 'k' && isCheckInItem(parts[2])) return { kind: 'check_in_tick', item: parts[2] };
  if (parts[1] === 'fw' && parts.length === 2) return { kind: 'fewer_cues' };
  if (parts[1] === 'kd' && parts.length === 2) return { kind: 'check_in_done' };
  if (parts[1] === 'lc' && parts.length === 2) return { kind: 'noticed_clear' };
  if (parts[1] === 'aa' && parts.length === 2) return { kind: 'ask_again' };
  if ((parts[1] === 'lo' || parts[1] === 'li') && parts.length === 2) return { kind: 'learning', on: parts[1] === 'li' };
  if ((parts[1] === 'w' || parts[1] === 'm') && parts[2] && READ_ID_RE.test(parts[2])) return { kind: parts[1] === 'w' ? 'why_this' : 'mute_menu', readId: parts[2] };
  if (parts[1] === 'x' && parts[2] && READ_ID_RE.test(parts[2]) && parts[3] && QUOTE_SYMBOL_RE.test(parts[3])) return { kind: 'mute_name', readId: parts[2], symbol: parts[3] };
  if (parts[1] === 'r' && parts[2] && READ_ID_RE.test(parts[2]) && (parts[3] === 'u' || parts[3] === 'd')) return { kind: 'rate', readId: parts[2], rating: parts[3] };
  if (parts[1] === 'y' && parts[2] && READ_ID_RE.test(parts[2]) && parts[3] && REASONS.has(parts[3])) return { kind: 'why', readId: parts[2], reason: parts[3] };
  // The "Noted" button left after a rating carries its read, so a reply to that read is filed as
  // the reader's own note on it. A bare `cl:n` is a button from before it did.
  if (parts[1] === 'n') return { kind: 'noted', readId: parts[2] && READ_ID_RE.test(parts[2]) ? parts[2] : null };
  return null;
}

/** A read's id: its kind's initial and its Sydney date, e.g. m20261118. */
export function readIdFor(kind: 'morning' | 'evening', sydneyDate: string): string {
  return `${kind === 'morning' ? 'm' : 'e'}${sydneyDate.replace(/-/g, '')}`;
}
