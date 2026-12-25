/**
 * A price line with its prices down the right and the reader's levels dashed across it, as alerts-sheet-v3.html draws
 * "Moves since you added it". `LineChart` has no prices and one level; `LinesChart` always starts at nought, which a
 * price does not. It has no side padding, so it sits flush in a `Sheet` as it is.
 */
import { FootDays } from '@/components/ScreenKitCharts';

/** One of the reader's levels. A `name` ("+5%", "Added", 8 letters at most) is printed at its line, in the margin. */
export type PriceLevel = number | { price: number; name: string };
/** Prices an alert covers: everything from this price up, or everything from it down. */
export type AlertArea = { side: 'above' | 'below'; price: number };

/** The height of a line of words in the margin. */
const WORDS_HIGH = 16;

/** Moves words that would sit on each other apart, keeping their order and staying on the chart. In percent of its height, top first. */
function apart(places: number[], gap: number): number[] {
  const out = [...places];
  for (let at = 1; at < out.length; at += 1) out[at] = Math.max(out[at]!, out[at - 1]! + gap);
  for (let at = out.length - 1; at >= 0; at -= 1) out[at] = Math.min(out[at]!, at === out.length - 1 ? 100 : out[at + 1]! - gap);
  return out;
}

export function PriceChart({ points, marks, markWords, levels = [], alerts = [], days = [], label, short = false }: {
  /** Closes, oldest first. */
  points: number[];
  /**
   * Prices for the gridlines, top first (`priceMarks` in tickers/candles.ts). Work them out from the closes and the
   * levels together: a level outside them has no place on this chart and is not drawn.
   */
  marks: number[];
  markWords: (mark: number) => string;
  /**
   * The reader's levels, dashed. Pass only those switched on. Give a level its name to have it in the margin: a price
   * down the right makes way for a name it would sit on. A bare number has no name, so the rows under the chart name
   * it. The lines are silent: `label` says them.
   */
  levels?: PriceLevel[];
  /** Where an alert fires, shaded blue, so a reader sees the line enter it. Say so in words above the chart. */
  alerts?: AlertArea[];
  days?: string[];
  /** What a screen reader hears for the chart. */
  label: string;
  /** 72px high in place of 200, for the first view of a half-height sheet. Pass four gridlines at most. */
  short?: boolean;
}) {
  const drawn = points.filter((point) => Number.isFinite(point));
  if (drawn.length < 2 || marks.length < 2) return null;
  const top = marks[0]!;
  const bottom = marks[marks.length - 1]!;
  const x = (place: number) => ((place / (drawn.length - 1)) * 100).toFixed(2);
  const y = (price: number) => (((top - price) / (top - bottom || 1)) * 100).toFixed(2);
  const last = drawn[drawn.length - 1]!;
  const up = last >= drawn[0]!;
  const inside = (price: number) => price <= top && price >= bottom;
  const shown = levels.map((level) => (typeof level === 'number' ? { price: level, name: '' } : level)).filter(({ price }) => inside(price));
  const gap = (WORDS_HIGH / (short ? 72 : 200)) * 100;
  const named = shown.filter(({ name }) => name).sort((a, b) => b.price - a.price);
  const spots = apart(named.map(({ price }) => Number(y(price))), gap);
  const areas = alerts
    .map(({ side, price }) => {
      const edge = Math.min(100, Math.max(0, Number(y(price))));
      return side === 'above' ? { side, from: 0, high: edge } : { side, from: edge, high: 100 - edge };
    })
    .filter(({ high }) => high > 0);
  const line = drawn.map((price, place) => `${x(place)} ${y(price)}`).join(' L');
  return (
    <div className="pb-[24px] pr-[60px]">
      <div className={`relative ${short ? 'h-[72px]' : 'h-[200px]'}`} data-price-chart>
        <svg role="img" aria-label={label} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {areas.map(({ side, from, high }, place) => (
            <rect key={`${side}-${place}`} data-alert-area={side} x="0" width="100" y={from.toFixed(2)} height={high.toFixed(2)} className="fill-blue-tint" />
          ))}
          {marks.map((mark) => (
            <line key={mark} x1="0" x2="100" y1={y(mark)} y2={y(mark)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {/* No wash under the line where alerts are shaded: two fills on one another say nothing. */}
          {areas.length > 0 ? null : <path data-wash d={`M${line} L100 100 L0 100 Z`} className={up ? 'fill-positive' : 'fill-negative'} opacity={0.1} />}
          {shown.map(({ price }, place) => (
            <line key={`${place}-${price}`} data-level={price} x1="0" x2="100" y1={y(price)} y2={y(price)} className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          ))}
          <path data-line d={`M${line}`} fill="none" className={up ? 'stroke-positive' : 'stroke-negative'} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span aria-hidden className={`absolute left-full h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel ${up ? 'bg-positive' : 'bg-negative'}`} style={{ top: `${y(last)}%` }} />
        {named.map(({ price, name }, place) => (
          <span key={`${name}-${price}`} data-level-name aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small font-semibold tabular-nums text-ink-2" style={{ top: `${spots[place]!.toFixed(2)}%` }}>
            {name}
          </span>
        ))}
        {marks.filter((mark) => spots.every((spot) => Math.abs(spot - Number(y(mark))) >= gap)).map((mark) => (
          <span key={mark} aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3" style={{ top: `${y(mark)}%` }}>
            {markWords(mark)}
          </span>
        ))}
        <FootDays days={days} />
      </div>
    </div>
  );
}
