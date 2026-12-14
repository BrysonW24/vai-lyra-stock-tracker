/**
 * The figures the Updates page draws as rows: the same session facts the published words were
 * written from, counted by the same rules (workers/stock_scanner/daily_read.py and solo-read.ts).
 * Server code only counts and sorts here; the scores and statuses are the engine's.
 */
import { demoDashboardData } from '@/lib/demo-data';
import { isStrongSetup } from '@/lib/strong-setups';
import type { SessionFacts, SessionRow } from '@/lib/updates/facts';
import { moveSide } from '@/lib/updates/flat-band';

/** The worker's strong line (ALERT_SCORE_THRESHOLD): at or above it the session before, a name was already strong. */
const WORKER_STRONG_SCORE = 75;
/** A group needs this many names to have an average, as in the worker. */
const GROUP_MIN = 3;

/** The worker's GROUP_NAMES, capitalised for a row. */
const GROUP_NAMES: Record<string, string> = {
  semiconductor: 'Semiconductors',
  software: 'Software',
  consumer_internet: 'Consumer internet',
  cybersecurity: 'Cybersecurity',
  ai_infrastructure: 'AI infrastructure',
  cloud_data: 'Cloud and data',
  enterprise_software: 'Enterprise software',
  mega_cap_platform: 'Mega-cap platforms',
  fintech_tech: 'Fintech',
};

export const groupName = (category: string) => GROUP_NAMES[category] ?? category.replace(/_/g, ' ');

export interface ViewName {
  symbol: string;
  company?: string;
  group: string;
}

export interface SessionView {
  names: number;
  up: number;
  down: number;
  flat: number;
  /** The middle day move in percent; null with no names. */
  middle: number | null;
  strong: Array<ViewName & { score: number; isNew: boolean }>;
  /** Strong the session before and not at this close. */
  left: Array<ViewName & { score: number }>;
  rises: Array<ViewName & { move: number }>;
  falls: Array<ViewName & { move: number }>;
  /** Best to worst. */
  groups: Array<{ name: string; mean: number }>;
}

const change = (row: SessionRow) => (row.stock_candles[0]!.close / row.stock_candles[1]!.close - 1) * 100;

/**
 * `wasStrongBy` follows whoever wrote the words above the rows: the published read goes by the score
 * the session before, Solo's own read by the status.
 */
export function sessionView(facts: Pick<SessionFacts, 'rows'>, wasStrongBy: 'score' | 'status'): SessionView {
  const companies = new Map(demoDashboardData.tickers.map((ticker) => [ticker.symbol.toUpperCase(), ticker.companyName]));
  const named = (row: SessionRow): ViewName => ({ symbol: row.symbol, company: companies.get(row.symbol), group: groupName(row.category) });
  const moves = facts.rows.map((row) => ({ row, move: change(row) })).sort((a, b) => b.move - a.move);
  const up = moves.filter((item) => moveSide(item.move) === 'up');
  const down = moves.filter((item) => moveSide(item.move) === 'down');
  const sorted = moves.map((item) => item.move).sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);

  const strongNow = (row: SessionRow) => isStrongSetup(row.stock_signals[0]!.signal_status);
  const strongBefore = (row: SessionRow) =>
    wasStrongBy === 'score' ? row.stock_signals[1]!.signal_score >= WORKER_STRONG_SCORE : isStrongSetup(row.stock_signals[1]!.signal_status);
  const scored = (row: SessionRow) => ({ ...named(row), score: row.stock_signals[0]!.signal_score });
  const byScore = [...facts.rows].sort((a, b) => b.stock_signals[0]!.signal_score - a.stock_signals[0]!.signal_score || a.symbol.localeCompare(b.symbol));

  const grouped = new Map<string, number[]>();
  for (const item of moves) grouped.set(item.row.category, [...(grouped.get(item.row.category) ?? []), item.move]);

  return {
    names: facts.rows.length,
    up: up.length,
    down: down.length,
    flat: moves.length - up.length - down.length,
    middle: sorted.length === 0 ? null : sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2,
    strong: byScore.filter(strongNow).map((row) => ({ ...scored(row), isNew: !strongBefore(row) })),
    left: byScore.filter((row) => strongBefore(row) && !strongNow(row)).map(scored),
    rises: up.slice(0, 5).map((item) => ({ ...named(item.row), move: item.move })),
    falls: down.slice(-5).reverse().map((item) => ({ ...named(item.row), move: item.move })),
    groups: [...grouped]
      .filter(([, members]) => members.length >= GROUP_MIN)
      .map(([category, members]) => ({ name: groupName(category), mean: members.reduce((sum, move) => sum + move, 0) / members.length }))
      .sort((a, b) => b.mean - a.mean),
  };
}
