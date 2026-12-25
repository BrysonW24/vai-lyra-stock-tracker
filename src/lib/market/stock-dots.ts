/**
 * Every scanned name on two measures at once (chart-scatter-v3.html): how much its price moved over three months, up the
 * chart, and what the price is for each $1 of a year's profit, across it. Pure, so each place can be checked by hand;
 * `readScanList` reads what goes in.
 *
 * Nothing is dropped. The names on the chart, the ones off it, the ones with no profit and the ones with a figure
 * missing add up to the whole scan, and a missing figure is never drawn as 0.
 */
import { moveSession, sharedSession } from '@/lib/home-words';
import { dayLabel } from '@/lib/local-day';
import { priceSource } from '@/lib/market/heat-words';
import type { ScanListRow } from '@/lib/market/scan-list';
import { NO_FIGURE_WORDS } from '@/lib/sec/company-value';
import type { Dot, DotName, Scale, StockDots } from '@/lib/market/dot-plot';
import { moveSide } from '@/lib/updates/flat-band';
import type { SignalRow } from '@/types/scanner';

/** Fewer names than this on the chart cannot say what most cost. */
export const ENOUGH = 10;

const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1_000, 2_000, 5_000, 10_000, 100_000, 1_000_000];
const inside = (start: number, end: number, step: number) => {
  const ticks: number[] = [];
  for (let tick = Math.floor(start / step) * step + step; tick < end; tick += step) ticks.push(tick);
  return ticks;
};
const byStep = (most: number, scaleAt: (step: number) => Omit<Scale, 'ticks'>): Scale => {
  for (const step of STEPS) {
    const { start, end } = scaleAt(step);
    const ticks = inside(start, end, step);
    if (ticks.length <= most || step === STEPS.at(-1)) return { start, end, ticks };
  }
  throw new Error('no step fits');
};
/** The value that `share` of the sorted ones are at or under. */
const upTo = (sorted: readonly number[], share: number) => sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)]!;

/** Ends at the round number that fits 9 in 10 of the names with a profit, so a few huge figures do not squash the rest. */
export function costScale(costs: readonly number[]): Scale {
  const sorted = [...costs].sort((a, b) => a - b);
  if (sorted.length === 0) return { start: 0, end: 10, ticks: [] };
  return byStep(6, (step) => ({
    start: Math.max(0, Math.ceil(sorted[0]! / (step / 2)) * (step / 2) - step / 2),
    end: Math.ceil(upTo(sorted, 0.9) / step) * step,
  }));
}

/** Holds 0 and every move given, unless a few far ones would take more than half the chart. */
export function moveScale(moves: readonly number[]): Scale {
  const sorted = [...moves].sort((a, b) => a - b);
  let low = Math.min(0, sorted[0] ?? 0);
  let high = Math.max(0, sorted.at(-1) ?? 0);
  const most = { low: Math.min(0, upTo(sorted, 0.05) ?? 0), high: Math.max(0, upTo(sorted, 0.95) ?? 0) };
  if (high - low > 2 * (most.high - most.low) && most.high > most.low) ({ low, high } = most);
  return byStep(5, (step) => ({
    start: Math.min(-step / 2, Math.floor(low / (step / 2)) * (step / 2)),
    end: Math.max(step / 2, Math.ceil(high / (step / 2)) * (step / 2)),
  }));
}

const middleOf = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(half)]! : (sorted[half - 1]! + sorted[half]!) / 2;
};
const at = (value: number, { start, end }: Scale) => ((value - start) / (end - start)) * 100;
const within = (value: number, { start, end }: Scale) => value >= start && value <= end;
const bySymbol = (a: DotName, b: DotName) => a.symbol.localeCompare(b.symbol);

export function stockDots(rows: readonly ScanListRow[]): StockDots {
  const names = rows.map((row): DotName => {
    const { value, reason } = row.pricePerDollarOfProfit;
    const said = { symbol: row.symbol, move: row.threeMonthMove, cost: value };
    if (reason === 'loss') return { ...said, lost: row.lostPerShare };
    if (value === null) return { ...said, why: `Profit: ${lower(NO_FIGURE_WORDS[reason])}` };
    return row.threeMonthMove === null ? { ...said, why: 'No price from three months ago' } : said;
  });
  const isLoss = new Set(rows.filter((row) => row.pricePerDollarOfProfit.reason === 'loss').map((row) => row.symbol));
  const costs = names.flatMap(({ cost }) => (cost === null ? [] : [cost]));
  const cost = costScale(costs);
  const placeable = names.filter((name): name is DotName & { move: number; cost: number } => name.cost !== null && name.move !== null && name.cost <= cost.end);
  const move = moveScale(placeable.map((name) => name.move));
  const on = placeable.filter((name) => within(name.move, move));
  const dots = on.map((name): Dot => ({ ...name, left: at(name.cost, cost), top: 100 - at(name.move, move) })).sort((a, b) => a.cost - b.cost || bySymbol(a, b));
  // A name past the end of the profit scale belongs off the chart whether or not its three months are known.
  const off = names.filter((name) => name.cost !== null && (name.cost > cost.end || (name.move !== null && !within(name.move, move)))).map(({ why: _why, ...name }) => name);
  const placed = new Set([...dots, ...off].map((name) => name.symbol));
  const middle = dots.length >= ENOUGH ? middleOf(costs) : null;
  const corner = names
    .filter((name) => middle !== null && placed.has(name.symbol) && name.cost! < middle && name.move !== null && moveSide(name.move) === 'up')
    .sort((a, b) => b.move! - a.move! || bySymbol(a, b));
  return {
    total: rows.length,
    dots,
    off: off.sort((a, b) => b.cost! - a.cost! || bySymbol(a, b)),
    loss: names.filter((name) => isLoss.has(name.symbol)).sort(bySymbol),
    missing: names.filter((name) => !isLoss.has(name.symbol) && !placed.has(name.symbol)).sort(bySymbol),
    middle,
    corner,
    above: corner.filter((name) => name.move! > move.end).length,
    cost,
    move,
  };
}

const lower = (words: string) => (/^(US|SEC) /.test(words) ? words : `${words[0]!.toLowerCase()}${words.slice(1)}`);

/** The words over and under the scan. A day is named only when every price is from it. */
export function scanWords(live: readonly SignalRow[]): { sub: string; source: string } {
  const shared = sharedSession(live);
  const day = shared ? dayLabel(moveSession(live[0]!)!.day) : null;
  const names = `${live.length} ${live.some((signal) => signal.symbol.includes('.')) ? '' : 'US '}${live.length === 1 ? 'name' : 'names'}`;
  return {
    sub: `${names} · ${day ?? 'different days'}`,
    source: shared ? priceSource({ day, open: shared.open }) : "Prices: Yahoo Finance, each name's last price",
  };
}
