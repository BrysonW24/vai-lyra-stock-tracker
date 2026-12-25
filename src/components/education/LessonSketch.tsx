/**
 * A lesson's drawn picture, for an idea no chart in the kit draws: two panels under each other, a before and an after, a
 * plan beside a score. It is written in the lesson's own entry as lines, boxes, dots and words on one small sheet, so a
 * new lesson needs no new component. For made-up pictures that teach: real figures belong in a kit chart with a scale.
 */

/** The colours a sketch may use: ink, three quiet greys (`grid` the faintest), the kit's first three line colours, and a gain and a loss. */
type Ink = 'ink' | 'quiet' | 'rule' | 'grid' | 'one' | 'two' | 'three' | 'positive' | 'negative';
type Fill = Ink | 'accent' | 'well' | 'panel' | 'positive-tint' | 'negative-tint' | 'blue-tint' | 'accent-tint';

/** One mark on the sheet, drawn in order. Places are in the sheet's own units, 1 for 1px on a 320 phone. */
export type SketchPart =
  | { /** Points, as "x,y x,y". */ line: string; ink: Ink; thick?: number; dash?: string }
  | { box: [x: number, y: number, wide: number, high: number]; round?: number; fill?: Fill; /** How much of the fill shows, 0 to 1. */ faint?: number; edge?: Ink }
  | { /** A filled outline, its corners as "x,y x,y". */ shape: string; fill: Fill; faint?: number }
  | {
      /** Equal cells filling the space: a basket of companies, a building's windows. */
      grid: [x: number, y: number, wide: number, high: number];
      across: number;
      down: number;
      /** Room between cells, across and down. */
      gap: [across: number, down: number];
      fill: Fill;
      /** The share of each cell lost, drawn red from its top, or of one cell alone, counted from 0. */
      lost?: { share: number; cell?: number };
    }
  | { dot: [x: number, y: number]; ink: Ink; size?: number }
  | { says: string; at: [x: number, y: number]; lean?: 'middle' | 'end'; /** Bold ink when left out. Small quiet, large, a figure at reading size, or the first line's colour. */ look?: 'quiet' | 'large' | 'figure' | 'one'; tone?: 'positive' | 'negative' | 'panel' };

/** The inks a key can name, each with the kit key's dot of the same colour. */
type KeyInk = 'ink' | 'quiet' | 'one' | 'two' | 'three';
export const KEY_SLOT = { ink: 'own', quiet: 'other', one: 0, two: 1, three: 2 } as const satisfies Record<KeyInk, unknown>;

export type Sketch = { size: [wide: number, high: number]; parts: SketchPart[]; /** What a line stands for, by the ink it is drawn in, when no word on the sheet says it. */ keys?: Array<{ name: string; ink: KeyInk }> };

const STROKE: Record<Ink, string> = { ink: 'stroke-ink', quiet: 'stroke-ink-3', rule: 'stroke-line-strong', grid: 'stroke-line', one: 'stroke-series-1', two: 'stroke-series-2', three: 'stroke-series-3', positive: 'stroke-positive', negative: 'stroke-negative' };
const FILL: Record<Fill, string> = { ink: 'fill-ink', quiet: 'fill-ink-3', rule: 'fill-line-strong', grid: 'fill-line', one: 'fill-series-1', two: 'fill-series-2', three: 'fill-series-3', positive: 'fill-positive', negative: 'fill-negative', accent: 'fill-accent', well: 'fill-well', panel: 'fill-panel', 'positive-tint': 'fill-positive-tint', 'negative-tint': 'fill-negative-tint', 'blue-tint': 'fill-blue-tint', 'accent-tint': 'fill-accent-tint' };
const WORDS = { strong: 'font-semibold', quiet: '', large: 'font-semibold', figure: 'font-bold', one: 'font-semibold' } as const;
const SAID = { strong: 'fill-ink', quiet: 'fill-ink-2', large: 'fill-ink', figure: 'fill-ink', one: 'fill-blue-info' } as const;
const HIGH = { strong: 12, quiet: 12, large: 20, figure: 16, one: 12 } as const;

function Part({ part }: { part: SketchPart }) {
  if ('line' in part) return <polyline points={part.line} fill="none" className={STROKE[part.ink]} strokeWidth={part.thick ?? 1} strokeDasharray={part.dash} strokeLinejoin="round" strokeLinecap="round" />;
  if ('box' in part) {
    const [x, y, wide, high] = part.box;
    return <rect x={x} y={y} width={wide} height={high} rx={part.round ?? 0} fillOpacity={part.faint} className={`${part.fill ? FILL[part.fill] : 'fill-none'} ${part.edge ? STROKE[part.edge] : ''}`} />;
  }
  if ('shape' in part) return <polygon points={part.shape} fillOpacity={part.faint} className={FILL[part.fill]} />;
  if ('grid' in part) {
    const { across, down, gap, lost } = part;
    const [x, y, wide, high] = part.grid;
    const cell = { wide: wide / across, high: high / down };
    return Array.from({ length: across * down }, (_, n) => {
      const spot = { x: x + (n % across) * cell.wide + gap[0] / 2, y: y + Math.floor(n / across) * cell.high + gap[1] / 2 };
      const size = { width: cell.wide - gap[0], height: cell.high - gap[1] };
      const gone = lost && (lost.cell ?? n) === n ? size.height * lost.share : 0;
      return (
        <g key={n}>
          <rect {...spot} {...size} className={FILL[part.fill]} />
          {gone > 0 ? <rect data-lost {...spot} width={size.width} height={gone} className={FILL.negative} /> : null}
        </g>
      );
    });
  }
  if ('dot' in part) return <circle cx={part.dot[0]} cy={part.dot[1]} r={part.size ?? 4.5} strokeWidth={2} className={`${FILL[part.ink]} stroke-panel`} />;
  const look = part.look ?? 'strong';
  return (
    <text x={part.at[0]} y={part.at[1]} textAnchor={part.lean} fontSize={HIGH[look]} className={`${WORDS[look]} ${part.tone ? FILL[part.tone] : SAID[look]}`}>
      {part.says}
    </text>
  );
}

/** The sheet, as wide as its card up to a large phone. `silent` leaves out the words and the name, for a small copy beside a title that names it. */
export function LessonSketch({ size: [wide, high], parts, label, silent = false }: Sketch & { label: string; silent?: boolean }) {
  return (
    <svg data-sketch viewBox={`0 0 ${wide} ${high}`} {...(silent ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })} className="mx-auto block h-auto w-full max-w-[360px] overflow-visible">
      {parts.map((part, place) => (silent && 'says' in part ? null : <Part key={place} part={part} />))}
    </svg>
  );
}
