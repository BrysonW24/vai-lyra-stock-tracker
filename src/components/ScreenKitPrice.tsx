/**
 * A price line with its prices down the right and the reader's levels dashed across it, as alerts-sheet-v3.html draws
 * "Moves since you added it". `LineChart` has no prices and one level; `LinesChart` always starts at nought, which a
 * price does not. It has no side padding, so it sits flush in a `Sheet` as it is.
 */
import { FootDays } from '@/components/ScreenKitCharts';

export function PriceChart({ points, marks, markWords, levels = [], days = [], label, short = false }: {
  /** Closes, oldest first. */
  points: number[];
  /**
   * Prices for the gridlines, top first (`priceMarks` in tickers/candles.ts). Work them out from the closes and the
   * levels together: a level outside them has no place on this chart and is not drawn.
   */
  marks: number[];
  markWords: (mark: number) => string;
  /** The reader's levels. The lines are silent and have no names: the rows under the chart name them, and `label` says them. */
  levels?: number[];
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
  const line = drawn.map((price, place) => `${x(place)} ${y(price)}`).join(' L');
  return (
    <div className="pb-[24px] pr-[60px]">
      <div className={`relative ${short ? 'h-[72px]' : 'h-[200px]'}`} data-price-chart>
        <svg role="img" aria-label={label} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {marks.map((mark) => (
            <line key={mark} x1="0" x2="100" y1={y(mark)} y2={y(mark)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          <path d={`M${line} L100 100 L0 100 Z`} className={up ? 'fill-positive' : 'fill-negative'} opacity={0.1} />
          {levels.filter((level) => level <= top && level >= bottom).map((level, place) => (
            <line key={`${place}-${level}`} data-level={level} x1="0" x2="100" y1={y(level)} y2={y(level)} className="stroke-ink-3" strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          ))}
          <path data-line d={`M${line}`} fill="none" className={up ? 'stroke-positive' : 'stroke-negative'} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span aria-hidden className={`absolute left-full h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel ${up ? 'bg-positive' : 'bg-negative'}`} style={{ top: `${y(last)}%` }} />
        {marks.map((mark) => (
          <span key={mark} aria-hidden className="absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3" style={{ top: `${y(mark)}%` }}>
            {markWords(mark)}
          </span>
        ))}
        <FootDays days={days} />
      </div>
    </div>
  );
}
