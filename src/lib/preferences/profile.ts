/**
 * One person's messaging preferences - the same shape for an account, a /subscribe reader, a circle
 * member and a no-account device. Pure and client-safe: types and validation only.
 *
 * Two layers. What the person CHOSE (only they change it) and what code NOTICED (it may change the
 * order of an update, never remove anything, and it expires). No model reads or writes either.
 * A preference decides what Lyra reports on, never what anyone should do about it.
 */
import { normaliseCheckIn, type CheckIn } from './check-in';
import { normaliseAnswers, type Answers } from './floor';
import { goalMessageOf, type GoalMessageChoice } from './goal-message';
import { marketReadsOf, type MarketReads } from './market-reads';
import choices from '../../../contracts/preferences/choices.json';
import { DEFAULT_SCHEDULE, normaliseSchedule, type Schedule } from './schedule';

/** 'penny' is a share price under US$5; the rest are bands of whole-company value. */
export type CapTier = 'penny' | 'micro' | 'small' | 'mid' | 'large' | 'mega';

export const CAP_TIERS = choices.capTiers as ReadonlyArray<{ id: CapTier; label: string; plain: string; minUsd: number; maxUsd: number | null }>;
/** Everything a person can tick about size: the share-price tick first, then the company bands. */
export const SIZE_TICKS: ReadonlyArray<{ id: CapTier; label: string; plain: string }> = [
  ...(choices.priceTicks as ReadonlyArray<{ id: CapTier; label: string; plain: string }>),
  ...CAP_TIERS,
];
export const SUBJECTS: readonly string[] = choices.subjects;
export const REGIONS: readonly string[] = choices.regions;

/** Said wherever someone chooses what to follow. */
export const PILOT_COVERAGE = 'Lyra is in pilot. A size with nothing behind it sends nothing yet.';

export const MAX_PROFILE_HOLDINGS = 20;
/** A noticed interest stops counting after this many days. */
export const NOTICED_DAYS = 30;

export type Detail = 'short' | 'full';

export interface Noticed {
  /** A ticker the person has been asking about. */
  symbol: string;
  /** ISO time it was last noticed. */
  at: string;
}

export interface PreferenceProfile {
  version: 1;
  /** Empty = every size. */
  capTiers: CapTier[];
  /** Empty = every subject. */
  subjects: string[];
  /** Empty = every region. */
  regions: string[];
  holdings: string[];
  detail: Detail;
  schedule: Schedule;
  /** Fun facts a day: none, one (after the first slot) or two (after each). */
  funFacts: 0 | 1 | 2;
  learning: boolean;
  noticed: Noticed[];
  /** What they tapped themselves, dated: see floor.ts. */
  answers: Answers;
  /** The one-time check-in, once it has been put to them. */
  checkIn: CheckIn | null;
  /** The morning and evening read on Telegram. Absent = on, not yet told (see market-reads.ts). */
  marketReads?: MarketReads;
  /** The one goal message a day, kept only once they have chosen. */
  goalMessage?: GoalMessageChoice;
}

export const EMPTY_PROFILE: PreferenceProfile = {
  version: 1,
  capTiers: [],
  subjects: [],
  regions: [],
  holdings: [],
  detail: 'full',
  schedule: DEFAULT_SCHEDULE,
  funFacts: 2,
  learning: true,
  noticed: [],
  answers: {},
  checkIn: null,
};

const SYMBOL_RE = /^[A-Z0-9][A-Z0-9.-]{0,11}$/;
const TIER_IDS: ReadonlySet<string> = new Set(SIZE_TICKS.map((tier) => tier.id));

const known = (raw: unknown, allowed: ReadonlySet<string>): string[] =>
  Array.isArray(raw) ? [...new Set(raw.filter((value): value is string => typeof value === 'string' && allowed.has(value)))] : [];

function symbol(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim().replace(/^\$/, '').toUpperCase();
  return SYMBOL_RE.test(value) ? value : null;
}

/** Anything stored or posted, cleaned to the shape above. Unknown values are dropped, never kept. */
export function normaliseProfile(raw: unknown, nowMs: number = Date.now()): PreferenceProfile {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const holdings = Array.isArray(input.holdings) ? input.holdings.map(symbol).filter((value): value is string => value !== null) : [];
  const learning = input.learning !== false;
  const oldest = nowMs - NOTICED_DAYS * 86_400_000;
  const noticed = learning && Array.isArray(input.noticed)
    ? input.noticed.flatMap((entry) => {
        const item = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        const name = symbol(item.symbol);
        const at = typeof item.at === 'string' ? Date.parse(item.at) : Number.NaN;
        return name && Number.isFinite(at) && at >= oldest ? [{ symbol: name, at: item.at as string }] : [];
      })
    : [];
  return {
    version: 1,
    capTiers: known(input.capTiers, TIER_IDS) as CapTier[],
    subjects: known(input.subjects, new Set(SUBJECTS)),
    regions: known(input.regions, new Set(REGIONS)),
    holdings: [...new Set(holdings)].slice(0, MAX_PROFILE_HOLDINGS),
    detail: input.detail === 'short' ? 'short' : 'full',
    schedule: normaliseSchedule(input.schedule),
    funFacts: input.funFacts === 0 || input.funFacts === 1 ? input.funFacts : 2,
    learning,
    noticed: noticed.slice(0, MAX_PROFILE_HOLDINGS),
    answers: normaliseAnswers(input.answers),
    checkIn: normaliseCheckIn(input.checkIn),
    ...(input.marketReads ? { marketReads: marketReadsOf(input) } : {}),
    ...(input.goalMessage ? { goalMessage: goalMessageOf(input) } : {}),
  };
}

/** Whether the person has chosen anything an update could be matched against. */
export function hasPicks(profile: PreferenceProfile): boolean {
  return profile.capTiers.length > 0 || profile.subjects.length > 0 || profile.holdings.length > 0;
}
