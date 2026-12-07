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
import { commandMap } from '@/lib/notifications/telegram-menu';
import { QUOTE_SYMBOL_RE } from '@/lib/world/fetch';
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

/** Short words people type that are shaped like tickers. A message holding one is a sentence, not a list. */
const NOT_NAMES = new Set(
  'A AM AN AND ANY ARE AT BE BOTH BUT BY CAN COOL DID DO DONE FOR GO GOT GREAT HAS HAVE HELLO HELP HEY HI HOLD HOW I IF IN IS IT ME MY NAH NICE NO NONE NOPE NOT NOW OF OK OKAY ON OR OWN PLS SEND SKIP SO SOON SURE TA THANKS THAT THE THEM THIS THX TO UP US WE WHAT WHEN WHERE WHICH WHO WHY WILL YEAH YEP YES YET YOU YOUR'.split(' '),
);

/**
 * A reply to "which names do you hold?", read by code only: a bare list of tickers, or null when it
 * is anything else, so a question asked half way through sign-up is still answered as a question.
 */
export function namesFromText(text: string): string[] | null {
  if (text.includes('?')) return null;
  const { symbols, rejected } = parseSymbols(text);
  if (!symbols.length || rejected.length) return null;
  const tickerShaped = symbols.every((symbol) => !NOT_NAMES.has(symbol) && symbol.replace(/\.[A-Z]{1,3}$/, '').length <= 6);
  return tickerShaped ? symbols : null;
}

/** The bare words people use to stop messages - the same `stop` as /stop. */
const STOP_WORDS = new Set(['STOP', 'UNSUBSCRIBE', 'CANCEL']);

export function parseCircleMessage(text: string): CircleCommand {
  const trimmed = text.trim().slice(0, MAX_TEXT_CHARS);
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
  | { kind: 'noted'; readId: string | null };

const READ_ID_RE = /^[me]\d{8}$/;
const REASONS = new Set(['long', 'short', 'late', 'wrong', 'more', 'other']);

export function parseCircleTap(data: string | undefined): CircleTap | null {
  if (!data || !data.startsWith('cl:') || data.length > 64) return null;
  const parts = data.split(':');
  if (parts[1] === 't' && parts[2] && /^[a-z_]{2,16}$/.test(parts[2])) return { kind: 'topic', topic: parts[2] };
  if (parts[1] === 'td' && parts.length === 2) return { kind: 'topics_done' };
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
