/**
 * Steps from a start to a total, as chart-waterfall-v3.html draws them (pure). What is printed must add up: the total
 * is rounded once and never changed, and each step is within one unit of its true figure.
 */

/**
 * Whole numbers of `unit` that add up to the rounded total. Rounding each step alone can leave a gap; it goes one unit
 * at a time to the steps whose rounding moved them furthest the other way, the last first, so no step carries it all
 * and none changes side. They run from `start`, which is rounded once and never changed either. Null when the steps are
 * not what lies between the two.
 */
export function addUp(steps: number[], total: number, unit: number, start = 0): { steps: number[]; total: number } | null {
  const exact = steps.map((step) => step / unit);
  const end = Math.round(total / unit);
  const near = exact.map((step) => Math.round(step));
  const gap = end - Math.round(start / unit) - near.reduce((sum, step) => sum + step, 0);
  const way = Math.sign(gap);
  if (![end, ...near].every(Number.isFinite) || Math.abs(exact.reduce((sum, step) => sum + step, 0) - (total - start) / unit) > 0.01) return null;
  const order = near.map((_, at) => at).sort((a, b) => way * (exact[b]! - near[b]! - (exact[a]! - near[a]!)) || b - a);
  for (const at of order.slice(0, Math.abs(gap))) near[at]! += way;
  return { steps: near.map((step) => step || 0), total: end || 0 };
}

export interface StepRow {
  name: string;
  /** The step's change, or the total itself. */
  value: number;
  /** The figure as printed. */
  text: string;
  /** A total is a bar from nought. The steps run on from it, or from nought when none comes first. */
  total?: boolean;
}

/** Where each bar begins and ends, and where nought is, in percent of the track. */
export function placeSteps(rows: StepRow[]): { nought: number; bars: Array<{ from: number; to: number }> } {
  let at = 0;
  const ends = rows.map(({ value, total }) => {
    const from = total ? 0 : at;
    at = total ? value : at + value;
    return { from, to: at };
  });
  const all = [0, ...ends.map(({ to }) => to)];
  const [low, high] = [Math.min(...all), Math.max(...all)];
  // The last two hundredths stay clear, so a line at the far end is inside the track.
  const place = (value: number) => (high > low ? ((value - low) / (high - low)) * 98 : 0);
  return { nought: place(0), bars: ends.map(({ from, to }) => ({ from: place(from), to: place(to) })) };
}
