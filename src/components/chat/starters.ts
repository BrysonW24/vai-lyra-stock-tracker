import { CalendarDays, Newspaper, Radar, Star, type LucideIcon } from 'lucide-react';

export interface Starter {
  q: string;
  icon: LucideIcon;
  group: 'desk' | 'discover' | 'research' | 'practice';
}

/**
 * Three questions to start from, by what Ask can read for this reader: their watchlist when they watch something, and
 * otherwise the market, the calendar and the radar. None is about the score. "What moved my portfolio today?" is not
 * one of them: Ask is not given a holding's move for the day, so it could not answer.
 */
export function starterQuestions({ watches }: { watches: boolean }): Starter[] {
  const market: Starter = { q: 'What moved the market today?', icon: Newspaper, group: 'research' };
  const calendar: Starter = { q: 'What is on the calendar this week?', icon: CalendarDays, group: 'research' };
  return watches
    ? [{ q: 'What changed on my watchlist?', icon: Star, group: 'practice' }, calendar, market]
    : [market, calendar, { q: 'What is new on the radar today?', icon: Radar, group: 'discover' }];
}
