import type { DayScore } from '@/lib/market/up-the-list';

/** The drawing's own five closes (chart-options-4-5-6, option 6). Made-up places and scores, for the visual library and the tests. */
const EIGHTS: Record<string, string[]> = {
  '2026-12-17': ['AVGO', 'MSFT', 'NVDA', 'AMD', 'PLTR', 'CRWD', 'TSM', 'ORCL'],
  '2026-12-18': ['AVGO', 'NVDA', 'MSFT', 'AMD', 'CRWD', 'PLTR', 'TSM', 'ORCL'],
  '2026-12-21': ['AVGO', 'NVDA', 'CRWD', 'MSFT', 'AMD', 'PLTR', 'TSM', 'ADBE'],
  '2026-12-22': ['NVDA', 'AVGO', 'CRWD', 'MSFT', 'ADBE', 'AMD', 'PLTR', 'TSM'],
  '2026-12-23': ['NVDA', 'AVGO', 'MSFT', 'CRWD', 'ADBE', 'PLTR', 'AMD', 'TSM'],
};
const LADDER = [88, 86, 82, 81, 79, 76, 74, 72];
const NAMES = [...new Set(Object.values(EIGHTS).flat())];

export const EXAMPLE_CLOSES: Array<{ symbol: string; days: DayScore[] }> = NAMES.map((symbol) => ({
  symbol,
  days: Object.entries(EIGHTS).map(([day, eight]) => ({ day, score: LADDER[eight.indexOf(symbol)] ?? 40 })),
}));
