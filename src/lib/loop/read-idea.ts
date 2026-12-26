/**
 * The one rule for which company Lyra offers a reader to try with pretend money. Home's goal card and the Test an idea
 * page both ask it, so on one day they never name different companies. It is the evening message's own rule
 * (`pickIdeas`): not a name they hold or watch, not one they muted, with both a reason and a risk. No memory is kept
 * of what a message already showed, so the first is the first company that is ready today.
 *
 * Any part that could not be read gives 'failed': a muted or held name is never shown because a read went wrong.
 *
 * The list of companies with a reason and a risk is the same for everyone, so it is kept for a few minutes, by the
 * day, and only when every part of it was read. What is the reader's own (holdings, watchlist, mutes) is read each time.
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { SYDNEY } from '@/lib/notifications/briefing-mode';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { paperBotHref, readPaperBotStart } from '@/lib/trading/paper-bot-link';
import { themeOf } from '@/lib/circle/briefing-edition';
import { companiesLookedAt, goalIdeas, ownCompanies, type GoalIdeaRows, type LookedAt } from '@/lib/circle/goal-ideas';
import { isWeekend, pickIdeas, type Idea, type Pick } from '@/lib/circle/goal-note';
import { readGoalIdeaRows } from '@/lib/circle/goal-read';
import { rows } from '@/lib/circle/read-sources';
import { todaysIdea, type LoopIdea, type TodaysIdea } from './idea';

const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
const orNull = <T,>(read: Promise<T>): Promise<T | null> => read.catch(() => null);
const sydneyDay = (nowMs: number) => new Date(nowMs).toLocaleDateString('en-CA', { timeZone: SYDNEY });

type Shared = { ideas: Idea[]; companies: NonNullable<GoalIdeaRows['companies']>; looked: LookedAt };
/** How long the shared list is kept. The scan it rests on changes hourly at most. */
export const SHARED_IDEAS_SECONDS = 600;

/** The day's companies, the same for every reader. Null when any part could not be read, and then nothing is kept. */
async function sharedIdeas(client: SupabaseLike, nowMs: number, date: string): Promise<Shared | null> {
  const key = `loop:ideas:${date}`;
  const kept = await cacheGet<Shared>(key).catch(() => null);
  if (kept && Array.isArray(kept.ideas) && Array.isArray(kept.companies) && kept.looked) return kept;
  const read = await orNull(readGoalIdeaRows(client, nowMs, date));
  const ideas = read ? goalIdeas(read) : null;
  const looked = read ? companiesLookedAt(read) : null;
  if (!read || !ideas || !looked || !read.companies) return null;
  const shared = { ideas, companies: read.companies, looked };
  await cacheSet(key, shared, SHARED_IDEAS_SECONDS).catch(() => false);
  return shared;
}

/** The names that are never offered to this reader. For someone with no account they come from whoever asks. */
export interface ReaderNames {
  held: string[];
  watched: string[];
  muted: (symbol: string) => boolean;
}

export type ChosenIdeas =
  /** The first is the one to show; the rest follow in the same order. Empty on a day with nothing new. */
  | ({ state: 'ready'; picks: Pick[] } & LookedAt)
  /** No company is shown at a weekend, as in the evening message. */
  | { state: 'weekend' }
  /** Some part could not be read, or no company could be checked: never told as a quiet day. */
  | { state: 'failed' };

/** The rule itself, for the names it is given. Null names mean they could not be read. */
export async function chooseIdeas(client: SupabaseLike, nowMs: number, names: ReaderNames | null | Promise<ReaderNames | null>): Promise<ChosenIdeas> {
  const date = sydneyDay(nowMs);
  const asked = Promise.resolve(names).catch(() => null);
  if (isWeekend(date)) return { state: 'weekend' };
  const [shared, own] = await Promise.all([sharedIdeas(client, nowMs, date).catch(() => null), asked]);
  if (!shared || !own) return { state: 'failed' };
  const allowed = shared.ideas.filter((idea) => !own.muted(idea.symbol));
  const picks = pickIdeas(date, { own: ownCompanies(own.held, own.watched, shared.companies), ideas: allowed, past: [], shown: [] }, (symbol) => (readPaperBotStart({ symbol }) ? paperBotHref(symbol) : null));
  if (!picks.length && shared.looked.lookedAt === 0) return { state: 'failed' };
  return { state: 'ready', picks, ...shared.looked };
}

/** A signed-in reader's own names. `client` is their own client, so each is read under row-level security. Null when any could not be read. */
async function readNames(client: SupabaseLike, userId: string): Promise<ReaderNames | null> {
  const names = (table: string) =>
    rows<{ symbol: string | null }>(client.from(table).select('symbol').eq('user_id', userId).eq('is_active', true).limit(1000)).then((found) => found.flatMap((row) => row.symbol ?? []));
  const [held, watched, prefs] = await Promise.all([
    orNull(names('portfolio_positions')),
    orNull(names('watchlist_items')),
    orNull(rows<Record<string, unknown>>(client.from('user_alert_preferences').select('muted_symbols, muted_themes').eq('user_id', userId).limit(1))),
  ]);
  if (!held || !watched || !prefs) return null;
  const symbols = new Set(list(prefs[0]?.muted_symbols));
  const themes = new Set(list(prefs[0]?.muted_themes));
  return { held, watched, muted: (symbol) => symbols.has(symbol) || themeOf(symbol).some((theme) => themes.has(theme)) };
}

/** The rule for one signed-in reader. Nothing of theirs is read at a weekend. */
export async function readIdeas(client: SupabaseLike, userId: string, nowMs: number): Promise<ChosenIdeas> {
  return isWeekend(sydneyDay(nowMs)) ? { state: 'weekend' } : chooseIdeas(client, nowMs, readNames(client, userId));
}

/** What a card can show of it: the first idea, or which kind of day it is without one. */
export type CardIdea = { state: 'idea'; idea: LoopIdea } | ({ state: 'none' } & LookedAt) | { state: 'weekend' } | { state: 'failed' };

export function cardIdea(chosen: ChosenIdeas): CardIdea {
  if (chosen.state !== 'ready') return chosen;
  const first = todaysIdea(chosen.picks[0] ?? null);
  if (first.state === 'idea') return first;
  const { lookedAt, unchecked, pricesOn } = chosen;
  return { state: 'none', lookedAt, unchecked, pricesOn };
}

/** Today's idea for the Test an idea page, which says the same on a weekend as on a day with nothing new. */
export async function readTodaysIdea(client: SupabaseLike, userId: string, nowMs: number): Promise<TodaysIdea> {
  const card = cardIdea(await readIdeas(client, userId, nowMs));
  return card.state === 'none' || card.state === 'weekend' ? { state: 'none' } : card;
}
