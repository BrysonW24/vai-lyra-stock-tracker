/**
 * A lesson's drawn picture, for an idea no chart in the kit draws: two panels under each other, a before and an after, a
 * plan beside a score. It is written in the lesson's own entry as lines, boxes, dots and words on one small sheet, so a
 * new lesson needs no new component. For made-up pictures that teach: real figures belong in a kit chart with a scale.
 */

/** The colours a sketch may use: ink, two quiet greys, and the kit's first two line colours. */
type Ink = 'ink' | 'quiet' | 'rule' | 'one' | 'two';

/** One mark on the sheet, drawn in order. Places are in the sheet's own units, 1 for 1px on a 320 phone. */
export type SketchPart =
  | { /** Points, as "x,y x,y". */ line: string; ink: Ink; thick?: number; dash?: string }
  | { box: [x: number, y: number, wide: number, high: number]; round?: number; fill?: Ink | 'well'; /** How much of the fill shows, 0 to 1. */ faint?: number; edge?: Ink }
  | { dot: [x: number, y: number]; ink: Ink; size?: number }
  | { says: string; at: [x: number, y: number]; lean?: 'middle' | 'end'; /** Bold ink, small quiet, large, or the first line's colour. */ look?: 'quiet' | 'large' | 'one' };

export type Sketch = { size: [wide: number, high: number]; parts: SketchPart[]; /** What a colour stands for, when no word on the sheet says it. */ keys?: Array<{ name: string; slot: 1 | 2 }> };

const STROKE: Record<Ink, string> = { ink: 'stroke-ink', quiet: 'stroke-ink-3', rule: 'stroke-line-strong', one: 'stroke-series-1', two: 'stroke-series-2' };
const FILL: Record<Ink | 'well', string> = { ink: 'fill-ink', quiet: 'fill-ink-3', rule: 'fill-line-strong', one: 'fill-series-1', two: 'fill-series-2', well: 'fill-well' };
const WORDS = { strong: 'fill-ink font-semibold', quiet: 'fill-ink-2', large: 'fill-ink font-semibold', one: 'fill-blue-info font-semibold' } as const;

function Part({ part }: { part: SketchPart }) {
  if ('line' in part) return <polyline points={part.line} fill="none" className={STROKE[part.ink]} strokeWidth={part.thick ?? 1} strokeDasharray={part.dash} strokeLinejoin="round" strokeLinecap="round" />;
  if ('box' in part) {
    const [x, y, wide, high] = part.box;
    return <rect x={x} y={y} width={wide} height={high} rx={part.round ?? 0} fillOpacity={part.faint} className={`${part.fill ? FILL[part.fill] : 'fill-none'} ${part.edge ? STROKE[part.edge] : ''}`} />;
  }
  if ('dot' in part) return <circle cx={part.dot[0]} cy={part.dot[1]} r={part.size ?? 4.5} strokeWidth={2} className={`${FILL[part.ink]} stroke-panel`} />;
  return (
    <text x={part.at[0]} y={part.at[1]} textAnchor={part.lean} fontSize={part.look === 'large' ? 20 : 12} className={WORDS[part.look ?? 'strong']}>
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
