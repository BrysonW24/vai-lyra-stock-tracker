import type { ReactNode } from 'react';
import { type Figure, FigureText, SKELETON, type Tone } from './Figure';

/**
 * Phone stat tile (phone standard section 5): eyebrow, one figure, one line of support. Never more
 * than two across, so the grid is fixed at two columns on a phone; four or more figures belong in a
 * list. The figure is typed and formatted here (section 6), never truncated (3b), and the tile is
 * the same height loading as loaded, so nothing shifts when the data arrives (3a).
 */
export function StatTileGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{children}</div>;
}

type TileValue =
  | { figure: Figure; /** Shown after a dash when the value is null. */ missing: string; rawValue?: never }
  | { /** Escape hatch for something that is not a figure (a word, a chart). */ rawValue: ReactNode; figure?: never; missing?: never };

export type StatTileProps = TileValue & {
  eyebrow: string;
  sub?: ReactNode;
  tone?: Tone;
  loading?: boolean;
};

export function StatTile(props: StatTileProps) {
  const { eyebrow, sub, tone, loading = false } = props;
  return (
    <div className="terminal-panel flex min-w-0 flex-col rounded-cell px-3 py-2.5" aria-busy={loading || undefined}>
      <p className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-3">{eyebrow}</p>
      <div className="mt-0.5 min-h-7">
        {loading ? (
          <>
            <span data-skeleton className={`mt-1 block h-5 w-20 ${SKELETON}`} />
            <span className="sr-only">Loading</span>
          </>
        ) : props.figure ? (
          <FigureText figure={props.figure} missing={props.missing} size="hero" tone={tone} />
        ) : (
          <span className="font-mono text-xl font-semibold text-ink">{props.rawValue}</span>
        )}
      </div>
      <div className="min-h-4 text-xs text-ink-3">
        {loading ? <span data-skeleton className={`mt-0.5 block h-3 w-14 ${SKELETON}`} /> : sub}
      </div>
    </div>
  );
}
