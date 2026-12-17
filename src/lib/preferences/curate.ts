/**
 * One shared set of items, ordered for one person - by code, never a model. The person's own names
 * first, then their chosen subjects and sizes, then what code noticed, then the rest; the original
 * order holds inside each group. A chosen size with nothing in it is said, never filled.
 */
import { SIZE_TICKS, hasPicks, type CapTier, type PreferenceProfile } from './profile';

export interface CurableItem {
  id: string;
  symbols: string[];
  theme: string;
  desk: string;
}

/** A company's size, or null when Lyra has no figure for it - which never counts as a match. */
export type SizeOf = (symbol: string) => CapTier | null;

export type Match = 'holding' | 'subject' | 'size' | 'noticed';

export interface Curated<T extends CurableItem> {
  items: T[];
  /** Why each shown item is where it is; items with no entry matched nothing. */
  matches: Map<string, Match[]>;
  /** Items left out because the person asked for short updates. */
  leftOut: number;
  /** Chosen sizes no item touches. */
  emptyTiers: CapTier[];
  /** The opening line. It states no number, so it can never disagree with the facts. */
  note: string;
  /** Share of shown items that match a pick; null when the person picked nothing. */
  relevance: number | null;
}

const RANK: Record<Match, number> = { holding: 3, subject: 2, size: 2, noticed: 1 };
const rank = (matches: Match[]): number => matches.reduce((best, match) => Math.max(best, RANK[match]), 0);
const sizeWords = (tier: CapTier) => `${SIZE_TICKS.find((entry) => entry.id === tier)!.label.toLowerCase()} companies`;

export function curate<T extends CurableItem>(items: T[], profile: PreferenceProfile, sizeOf: SizeOf): Curated<T> {
  const holdings = new Set(profile.holdings);
  const noticed = new Set(profile.noticed.map((entry) => entry.symbol));
  const subjects = new Set(profile.subjects);
  const tiers = new Set<CapTier>(profile.capTiers);
  const seenTiers = new Set<CapTier>();
  const matches = new Map<string, Match[]>();

  for (const item of items) {
    const symbols = item.symbols.map((value) => value.toUpperCase());
    const sizes = symbols.map(sizeOf).filter((value): value is CapTier => value !== null);
    sizes.forEach((size) => seenTiers.add(size));
    const found: Match[] = [];
    if (symbols.some((value) => holdings.has(value))) found.push('holding');
    if (subjects.has(item.theme) || subjects.has(item.desk)) found.push('subject');
    if (sizes.some((size) => tiers.has(size))) found.push('size');
    if (profile.learning && symbols.some((value) => noticed.has(value))) found.push('noticed');
    if (found.length > 0) matches.set(item.id, found);
  }

  const ordered = items
    .map((item, index) => ({ item, index, score: rank(matches.get(item.id) ?? []) }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const matched = ordered.filter((entry) => entry.score > 0);
  // Short keeps the matches; with none, it keeps one item so the message is never empty.
  const kept = profile.detail === 'short' && hasPicks(profile) ? (matched.length > 0 ? matched : ordered.slice(0, 1)) : ordered;
  const shown = kept.map((entry) => entry.item);
  const picked = shown.filter((item) => (matches.get(item.id) ?? []).some((match) => match !== 'noticed')).length;
  const emptyTiers = profile.capTiers.filter((tier) => tier !== 'penny' && !seenTiers.has(tier));
  const leftOut = items.length - shown.length;

  const parts: string[] = [];
  if (hasPicks(profile)) parts.push(picked > 0 ? 'What you follow is first' : 'Nothing on what you follow today');
  if (emptyTiers.length > 0) parts.push(`Nothing for ${emptyTiers.map(sizeWords).join(' or ')} today`);
  if (leftOut > 0) parts.push('The rest is left out, as you asked');

  return {
    items: shown,
    matches,
    leftOut,
    emptyTiers,
    relevance: hasPicks(profile) && shown.length > 0 ? picked / shown.length : null,
    note: parts.length > 0 ? `${parts.join('. ')}.` : '',
  };
}
