/**
 * The context card as a message reads it: a line or two code writes about the reader, to sit under an
 * alert or a report. No model, no money amounts (a message can land on a shared screen), and nothing
 * when the card has nothing to say or cannot be read - a message never waits on it or fails on it.
 *
 * SERVER ONLY. A sender passes the service client; the card names the reader's id in every query.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildContextCard, type CardHolding, type ContextCard } from '@/lib/ai/context-card';

const TIMEOUT_MS = 3_000;

const PLAN_WORDS: Partial<Record<CardHolding['plan'], string>> = {
  inside: 'inside your plan',
  at_or_below_stop: 'at or below your stop',
  at_or_above_target: 'at or above your target',
};

const predatesSplit = (symbol: string) => `Your ${symbol} level was set before a share split and is not being checked.`;
const notChecked = (symbols: string[]) => `Levels not checked, because share split history could not be read: ${symbols.join(', ')}.`;

/** Why a level they wrote is not being checked, or nothing when every one is. */
function leftOutWords(holding: CardHolding): string {
  if (!holding.levelsLeftOut) return '';
  return holding.levelsPredateSplit ? predatesSplit(holding.symbol) : notChecked([holding.symbol]);
}

function linesFor(card: ContextCard, symbol: string | null): string[] {
  if (symbol) {
    const holding = card.holdings?.find((entry) => entry.symbol === symbol);
    if (holding) {
      const weight = holding.weightPct === null ? '' : `, ${holding.weightPct}% of it`;
      const plan = PLAN_WORDS[holding.plan];
      const why = leftOutWords(holding);
      return [`${symbol} is in your book${weight}${plan ? `, ${plan}` : ''}.${why ? ` ${why}` : ''}`];
    }
    // An unread book is not an empty one, so nothing is said about whether they hold it.
    return card.holdings !== null && card.follows.watch?.includes(symbol) ? [`${symbol} is on your watchlist.`] : [];
  }

  const lines: string[] = [];
  const past = (plan: CardHolding['plan']) => (card.holdings ?? []).filter((entry) => entry.plan === plan).map((entry) => entry.symbol);
  const levels = [
    past('at_or_below_stop').length ? `at or below your stop: ${past('at_or_below_stop').join(', ')}` : '',
    past('at_or_above_target').length ? `at or above your target: ${past('at_or_above_target').join(', ')}` : '',
  ].filter(Boolean);
  if (levels.length) lines.push(`In your book, ${levels.join('; ')}.`);
  const leftOut = (card.holdings ?? []).filter((entry) => entry.levelsLeftOut);
  for (const entry of leftOut.filter((entry) => entry.levelsPredateSplit)) lines.push(predatesSplit(entry.symbol));
  const unread = leftOut.filter((entry) => !entry.levelsPredateSplit).map((entry) => entry.symbol);
  if (unread.length) lines.push(notChecked(unread));
  return lines;
}

/** Zero or more plain lines about this reader; with a `symbol`, at most one, about that name. Never throws. */
export async function cardMessageLines(client: SupabaseClient, userId: string, symbol?: string | null): Promise<string[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), TIMEOUT_MS);
    });
    const card = await Promise.race([buildContextCard(client, userId), late]);
    return card ? linesFor(card, symbol?.trim().toUpperCase() || null) : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
