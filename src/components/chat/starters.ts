import { CalendarDays, GraduationCap, Newspaper, Radar, Rocket, Star, TrendingUp, Wallet, type LucideIcon } from 'lucide-react';

export interface Starter {
  q: string;
  icon: LucideIcon;
  group: 'desk' | 'discover' | 'research' | 'practice' | 'learn';
}

const MARKET: Starter = { q: 'What moved the market today?', icon: Newspaper, group: 'research' };
const CALENDAR: Starter = { q: 'What is on the calendar this week?', icon: CalendarDays, group: 'research' };
const WATCHLIST: Starter = { q: 'What changed on my watchlist?', icon: Star, group: 'practice' };
const RADAR: Starter = { q: 'What is new on the radar today?', icon: Radar, group: 'discover' };

/**
 * Three questions to start from, by what Ask can read for this reader: their watchlist when they watch something, and
 * otherwise the market, the calendar and the radar. None is about the score. "What moved my portfolio today?" is not
 * one of them: Ask is not given a holding's move for the day, so it could not answer.
 */
export function starterQuestions({ watches }: { watches: boolean }): Starter[] {
  return watches ? [WATCHLIST, CALENDAR, MARKET] : [MARKET, CALENDAR, RADAR];
}

/**
 * The five on the Ask page (ask-page-v3.html, 1 and 2). The radar question stands where "What moved my portfolio today?"
 * is drawn, until Ask is given each holding's move.
 */
export function pageStarters({ watches }: { watches: boolean }): Starter[] {
  const small: Starter = { q: 'What small companies stand out today?', icon: Rocket, group: 'discover' };
  return watches
    ? [small, WATCHLIST, RADAR, MARKET, CALENDAR]
    : [small, MARKET, CALENDAR, RADAR, { q: 'What does RSI mean?', icon: GraduationCap, group: 'learn' }];
}

/**
 * Once the day's free answers are gone (21): only what Lyra answers with figures and no AI, a stock the scan has or what
 * the reader holds. With no such stock known, none is named.
 */
export function figureStarters({ symbol, holds }: { symbol: string | null; holds: boolean }): Starter[] {
  return [
    ...(symbol ? [{ q: `How is ${symbol} doing?`, icon: TrendingUp, group: 'discover' as const }] : []),
    ...(holds ? [{ q: 'How are my holdings doing?', icon: Wallet, group: 'desk' as const }] : []),
  ];
}
