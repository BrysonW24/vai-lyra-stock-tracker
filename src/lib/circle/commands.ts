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
import { QUOTE_SYMBOL_RE } from '@/lib/world/fetch';
import type { FeedbackKind } from '@/lib/preferences/requests';
import { MAX_HOLDINGS } from './store';

export const CIRCLE_START_PREFIX = { invite: 'c', owner: 'o' } as const;

export type CircleCommand =
  | { kind: 'help' }
  | { kind: 'world' }
  | { kind: 'read' }
  | { kind: 'me' }
  | { kind: 'topics' }
  | { kind: 'sizes' }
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

const SIMPLE: Record<string, CircleCommand['kind']> = {
  help: 'help',
  start: 'help',
  world: 'world',
  markets: 'world',
  read: 'read',
  update: 'read',
  me: 'me',
  topics: 'topics',
  follow: 'topics',
  sizes: 'sizes',
  requests: 'requests',
  forget: 'forget',
  pause: 'pause',
  stop: 'stop',
  unsubscribe: 'stop',
  resume: 'resume',
  leave: 'leave',
  privacy: 'privacy',
  members: 'members',
  feedbacks: 'feedbacks',
  invite: 'invite',
};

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
  if (name === 'hold' || name === 'add') {
    const { symbols, rejected } = parseSymbols(args);
    return { kind: 'hold', symbols, rejected };
  }
  if (name === 'drop' || name === 'remove') return { kind: 'drop', symbols: parseSymbols(args).symbols };
  if (name === 'feedback') return { kind: 'feedback', text: args, about: 'other' };
  if (name === 'idea' || name === 'bug' || name === 'praise') return { kind: 'feedback', text: args, about: name };
  if (name === 'tickers' || name === 'ticker') return { kind: 'tickers', text: args };
  if (name === 'announce') return { kind: 'announce', text: args };
  if (name === 'kick' || name === 'demote') {
    // The number from /members, or a first name (matched in full, ignoring case).
    const index = /^\d{1,3}$/.test(args) ? Number(args) : null;
    const who = index === null && args ? args.slice(0, 64) : null;
    return { kind: name, index, name: who };
  }
  if (name === 'ask') return args ? { kind: 'ask', text: args } : { kind: 'help' };
  const simple = SIMPLE[name];
  if (simple) return { kind: simple } as CircleCommand;
  return { kind: 'unknown', name: name.slice(0, 32) };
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
