/**
 * What /tickers and /feedback were asked - pure parsing, no I/O. Everything a person types is data:
 * symbols are matched against the shapes Lyra already accepts, a company size against fixed words,
 * and a note is kept as text. Nothing here reaches a model or changes a setting.
 */
import { QUOTE_SYMBOL_RE, YAHOO_SUFFIXES } from '@/lib/world/fetch';
import type { CapTier } from './profile';

export const MAX_SYMBOLS_PER_REQUEST = 10;
export const MAX_SYMBOLS_PER_DAY = 20;
export const MAX_NOTE_CHARS = 1_000;

export const FEEDBACK_KINDS = ['bug', 'idea', 'praise', 'other'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export type RequestKind = 'ticker' | 'coverage_tier' | FeedbackKind;

export const REQUEST_LOGGED = 'Logged for the pilot, thank you. No date promised.';

const TIER_PATTERNS: ReadonlyArray<[CapTier, RegExp]> = [
  ['penny', /\bpenny(?:[ -]?caps?)?(?: stocks?)?\b/gi],
  ['micro', /\bmicro(?:[ -]?caps?)?(?: stocks?)?\b/gi],
  ['small', /\bsmall[ -]?caps?\b/gi],
  ['mid', /\bmid[ -]?caps?\b/gi],
  ['mega', /\b(?:mega|ultra[ -]?large)[ -]?caps?\b/gi],
  ['large', /\blarge[ -]?caps?\b/gi],
];

/** US share classes use a dot too (BRK.B); any other dot must be an exchange suffix. */
const SHARE_CLASS_RE = /^[A-Z]{1,5}\.[A-C]$/;

function isTicker(token: string): boolean {
  if (!QUOTE_SYMBOL_RE.test(token)) return false;
  const dot = token.lastIndexOf('.');
  return dot < 0 || YAHOO_SUFFIXES.has(token.slice(dot + 1)) || SHARE_CLASS_RE.test(token);
}

/** Words people put around tickers. Several are also real tickers (ON, ALL), so one counts when it was plainly meant. */
const FILLER = new Set(('A ADD ALL ALSO AN AND ARE CAN CHANCE FOR GET I IN IS IT LIKE LOOK ME MORE MY NEED OF ON OR PLEASE PLUS SEE SOME STOCK STOCKS THANKS THAT THE THEM TICKER TICKERS TO TOO WANT WE WITH YOU').split(' '));

export interface TickerRequest {
  symbols: string[];
  tiers: CapTier[];
  /** Words that are neither, a few of them, to say back. */
  rejected: string[];
}

export function parseTickerRequest(text: string): TickerRequest {
  let rest = text.slice(0, MAX_NOTE_CHARS);
  const tiers: CapTier[] = [];
  for (const [tier, pattern] of TIER_PATTERNS) {
    const without = rest.replace(pattern, ' ');
    if (without !== rest) tiers.push(tier);
    rest = without;
  }
  const symbols: string[] = [];
  const rejected: string[] = [];
  const hasLowerCase = /[a-z]/.test(rest);
  for (const raw of rest.split(/[\s,;]+/)) {
    const token = raw.replace(/^\$/, '').replace(/[.]+$/, '').toUpperCase();
    if (!token) continue;
    // Meant as a ticker: written with a $, or in capitals among lower-case words.
    const deliberate = raw.startsWith('$') || (hasLowerCase && raw === raw.toUpperCase() && raw.length > 1);
    if (FILLER.has(token) && !deliberate) continue;
    if (isTicker(token) && symbols.length < MAX_SYMBOLS_PER_REQUEST) {
      if (!symbols.includes(token)) symbols.push(token);
    } else if (rejected.length < 5) rejected.push(raw.slice(0, 16));
  }
  return { symbols, tiers, rejected };
}

export interface StoredRequest {
  readerRef: string;
  channel: 'telegram' | 'email' | 'app';
  kind: RequestKind;
  symbols: string[];
  tier: CapTier | null;
  note: string;
  /** The channel's own id for the message, so a redelivery saves once. */
  sourceId: string;
  at: string;
}

export interface Tally {
  symbols: Array<{ symbol: string; readers: number }>;
  tiers: Array<{ tier: CapTier; readers: number }>;
  notes: Record<FeedbackKind, number>;
}

/** Requests ranked by how many different people asked - one person asking ten times is one. */
export function tally(requests: readonly StoredRequest[]): Tally {
  const symbols = new Map<string, Set<string>>();
  const tiers = new Map<CapTier, Set<string>>();
  const notes: Record<FeedbackKind, number> = { bug: 0, idea: 0, praise: 0, other: 0 };
  const seen = new Set<string>();
  for (const request of requests) {
    // A retried save is one request.
    const key = `${request.readerRef}|${request.sourceId}|${request.kind}|${request.tier ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const symbol of request.symbols) symbols.set(symbol, (symbols.get(symbol) ?? new Set()).add(request.readerRef));
    if (request.tier) tiers.set(request.tier, (tiers.get(request.tier) ?? new Set()).add(request.readerRef));
    if ((FEEDBACK_KINDS as readonly string[]).includes(request.kind)) notes[request.kind as FeedbackKind] += 1;
  }
  const ranked = <K extends string>(map: Map<K, Set<string>>) =>
    [...map.entries()].map(([name, readers]) => ({ name, readers: readers.size })).sort((a, b) => b.readers - a.readers || (a.name < b.name ? -1 : 1));
  return {
    symbols: ranked(symbols).map(({ name, readers }) => ({ symbol: name, readers })),
    tiers: ranked(tiers).map(({ name, readers }) => ({ tier: name, readers })),
    notes,
  };
}
