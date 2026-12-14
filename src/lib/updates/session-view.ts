/**
 * The figures the Updates page draws as rows: the same session facts the published words were
 * written from, counted by the rules of whoever wrote the words - the worker's build_facts
 * (workers/stock_scanner/daily_read.py, daily mode) for the published read, solo-read.ts for Solo.
 * tests/fixtures/session_view_rows.json is checked against both this and the worker.
 * Server code only counts and sorts here; the scores and statuses are the engine's.
 */
import { demoDashboardData } from '@/lib/demo-data';
import { newYorkDay } from '@/lib/live-signals';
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

/** A day move in percent; none without both closes and a positive previous one. */
const percent = (now: number | undefined, before: number | undefined) =>
  now === undefined || before === undefined || !(before > 0) || !Number.isFinite(now) ? null : (now / before - 1) * 100;

/** The value most entries share, the first met on a tie (Python's Counter.most_common). */
function mostShared(values: number[]): number | undefined {
  const tally = new Map<number, number>();
  for (const value of values) tally.set(value, (tally.get(value) ?? 0) + 1);
  return [...tally].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** One name as the page counts it. */
interface Counted {
  row: SessionRow;
  score: number;
  status: string;
  wasStrong: boolean;
  move: number | null;
}

/** Solo's own read (soloFigures): every row, its two bars, strong the session before by status. */
function countedBySolo(rows: SessionRow[]): Counted[] {
  return rows.map((row) => ({
    row,
    score: row.stock_signals[0]!.signal_score,
    status: row.stock_signals[0]!.signal_status,
    wasStrong: isStrongSetup(row.stock_signals[1]!.signal_status),
    move: percent(row.stock_candles[0]!.close, row.stock_candles[1]!.close),
  }));
}

/**
 * The worker's rules: only names on the newest session and scored through its last bar; a move only
 * against the previous-close time most names share; strong the session before by score.
 */
function countedByWorker(rows: SessionRow[]): Counted[] {
  const dayOf = (time: number) => newYorkDay(time / 1000);
  const read = rows.flatMap((row) => {
    const signals = row.stock_signals
      .map((signal) => ({ ...signal, time: Date.parse(signal.candle_time) }))
      .filter((signal) => Number.isFinite(signal.time) && Number.isFinite(signal.signal_score))
      .sort((a, b) => b.time - a.time);
    const newest = signals[0];
    if (!newest) return [];
    const session = dayOf(newest.time);
    const prior = signals.find((signal) => dayOf(signal.time) < session);
    // A close of zero, or none, is no close at all, so the bar before it becomes the previous one.
    const candles = row.stock_candles
      .map((candle) => ({ time: Date.parse(candle.candle_time), close: candle.close }))
      .filter((candle) => Number.isFinite(candle.time) && candle.close > 0)
      .sort((a, b) => a.time - b.time);
    const before = candles.filter((candle) => dayOf(candle.time) < session).at(-1);
    return [{ row, newest, prior, session, close: candles.find((candle) => candle.time === newest.time)?.close, before }];
  });
  const session = read.map((item) => item.session).sort().at(-1);
  const onSession = read.filter((item) => item.session === session);
  const closeBar = Math.max(...onSession.map((item) => item.newest.time));
  const priorTime = mostShared(onSession.flatMap((item) => (item.before ? [item.before.time] : [])));
  return onSession
    .filter((item) => item.newest.time === closeBar)
    .map(({ row, newest, prior, close, before }) => ({
      row,
      score: newest.signal_score,
      status: newest.signal_status,
      wasStrong: prior !== undefined && prior.signal_score >= WORKER_STRONG_SCORE,
      move: before && before.time === priorTime ? percent(close, before.close) : null,
    }));
}

export function sessionView(facts: Pick<SessionFacts, 'rows'>, writer: 'worker' | 'solo'): SessionView {
  const companies = new Map(demoDashboardData.tickers.map((ticker) => [ticker.symbol.toUpperCase(), ticker.companyName]));
  const named = (row: SessionRow): ViewName => ({ symbol: row.symbol, company: companies.get(row.symbol), group: groupName(row.category) });
  const counted = writer === 'worker' ? countedByWorker(facts.rows) : countedBySolo(facts.rows);
  const moves = counted.flatMap(({ row, move }) => (move === null ? [] : [{ row, move }])).sort((a, b) => b.move - a.move);
  const up = moves.filter((item) => moveSide(item.move) === 'up');
  const down = moves.filter((item) => moveSide(item.move) === 'down');
  const sorted = moves.map((item) => item.move).sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);

  const byScore = [...counted].sort((a, b) => b.score - a.score || a.row.symbol.localeCompare(b.row.symbol));
  const scored = (item: Counted) => ({ ...named(item.row), score: item.score });

  const grouped = new Map<string, number[]>();
  for (const item of moves) grouped.set(item.row.category, [...(grouped.get(item.row.category) ?? []), item.move]);

  return {
    names: counted.length,
    up: up.length,
    down: down.length,
    flat: moves.length - up.length - down.length,
    middle: sorted.length === 0 ? null : sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2,
    strong: byScore.filter((item) => isStrongSetup(item.status)).map((item) => ({ ...scored(item), isNew: !item.wasStrong })),
    left: byScore.filter((item) => item.wasStrong && !isStrongSetup(item.status)).map(scored),
    rises: up.slice(0, 5).map((item) => ({ ...named(item.row), move: item.move })),
    falls: down.slice(-5).reverse().map((item) => ({ ...named(item.row), move: item.move })),
    groups: [...grouped]
      .filter(([, members]) => members.length >= GROUP_MIN)
      .map(([category, members]) => ({ name: groupName(category), mean: members.reduce((sum, move) => sum + move, 0) / members.length }))
      .sort((a, b) => b.mean - a.mean),
  };
}
