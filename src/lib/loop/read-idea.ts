/**
 * Today's idea for one signed-in reader, for the Test an idea page. It is chosen by the rule the evening message
 * uses (`pickIdea`): not a name they hold or watch, not one they muted, with both a reason and a risk. The page
 * keeps no memory of what a message already showed, so it is the first company that is ready today.
 *
 * `client` is the reader's own client, so their holdings, watchlist and mutes are read under row-level security.
 * Any part that could not be read gives 'failed': a muted or held name is never shown because a read went wrong.
 */
import { SYDNEY } from '@/lib/notifications/briefing-mode';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { paperBotHref, readPaperBotStart } from '@/lib/trading/paper-bot-link';
import { themeOf } from '@/lib/circle/briefing-edition';
import { goalIdeas, ownCompanies } from '@/lib/circle/goal-ideas';
import { isWeekend, pickIdea } from '@/lib/circle/goal-note';
import { readGoalIdeaRows } from '@/lib/circle/goal-read';
import { rows } from '@/lib/circle/read-sources';
import { loopIdea, type TodaysIdea } from './idea';

const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
const orNull = <T,>(read: Promise<T>): Promise<T | null> => read.catch(() => null);

export async function readTodaysIdea(client: SupabaseLike, userId: string, nowMs: number): Promise<TodaysIdea> {
  const date = new Date(nowMs).toLocaleDateString('en-CA', { timeZone: SYDNEY });
  // No company is shown at a weekend, as in the message.
  if (isWeekend(date)) return { state: 'none' };
  const names = (table: string) =>
    rows<{ symbol: string | null }>(client.from(table).select('symbol').eq('user_id', userId).eq('is_active', true).limit(1000)).then((found) => found.flatMap((row) => row.symbol ?? []));
  const [shared, held, watched, prefs] = await Promise.all([
    orNull(readGoalIdeaRows(client, nowMs, date)),
    orNull(names('portfolio_positions')),
    orNull(names('watchlist_items')),
    orNull(rows<Record<string, unknown>>(client.from('user_alert_preferences').select('muted_symbols, muted_themes').eq('user_id', userId).limit(1))),
  ]);
  const ideas = shared ? goalIdeas(shared) : null;
  if (!shared || !ideas || !held || !watched || !prefs || !shared.companies) return { state: 'failed' };

  const mutedSymbols = new Set(list(prefs[0]?.muted_symbols));
  const mutedThemes = new Set(list(prefs[0]?.muted_themes));
  const allowed = ideas.filter((idea) => !mutedSymbols.has(idea.symbol) && !themeOf(idea.symbol).some((theme) => mutedThemes.has(theme)));
  const pick = pickIdea(date, { own: ownCompanies(held, watched, shared.companies), ideas: allowed, past: [], shown: [] }, (symbol) => (readPaperBotStart({ symbol }) ? paperBotHref(symbol) : null));
  return pick ? { state: 'idea', idea: loopIdea(pick) } : { state: 'none' };
}
