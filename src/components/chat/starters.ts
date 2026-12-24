import { CalendarDays, Newspaper, PieChart, Radar, Star, type LucideIcon } from 'lucide-react';

export interface Starter {
  q: string;
  icon: LucideIcon;
  group: 'desk' | 'discover' | 'research' | 'practice';
}

/**
 * Three questions to start from, by what Ask can read for this reader: their portfolio when they hold something, their
 * watchlist when they watch something, and otherwise the market, the calendar and the radar. None is about the score.
 */
export function starterQuestions({ holds, watches }: { holds: boolean; watches: boolean }): Starter[] {
  const market: Starter = { q: 'What moved the market today?', icon: Newspaper, group: 'research' };
  const own: Starter[] = [
    ...(holds ? [{ q: 'What moved my portfolio today?', icon: PieChart, group: 'desk' as const }] : []),
    ...(watches ? [{ q: 'What changed on my watchlist?', icon: Star, group: 'practice' as const }] : []),
  ];
  return [
    ...(own.length > 0 ? own : [market]),
    { q: 'What is on the calendar this week?', icon: CalendarDays, group: 'research' as const },
    ...(own.length > 0 ? [market] : [{ q: 'What is new on the radar today?', icon: Radar, group: 'discover' as const }]),
  ].slice(0, 3);
}
