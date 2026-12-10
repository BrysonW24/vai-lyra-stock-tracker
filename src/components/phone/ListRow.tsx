import Link from 'next/link';
import type { ReactNode } from 'react';
import { type Figure, FigureText, SKELETON } from './Figure';

/**
 * Phone list row (phone standard section 5): logo or icon, a name over one line of support, and at
 * most three typed figures on the right (enforced by the tuple type). The whole row is the 44px tap
 * target. Figures are formatted here, never truncated; the name and support line may truncate.
 */
export interface RowFigure {
  figure: Figure;
  missing: string;
  label?: string;
}
export type RowFigures = readonly [RowFigure] | readonly [RowFigure, RowFigure] | readonly [RowFigure, RowFigure, RowFigure];

interface Common {
  leading?: ReactNode;
  title: ReactNode;
  support?: ReactNode;
  href?: string;
  loading?: boolean;
}
type RowProps =
  | (Common & { figures?: RowFigures; rawTrailing?: never })
  | (Common & { /** Escape hatch for something that is not a figure. */ rawTrailing: ReactNode; figures?: never });

export function ListRow(props: RowProps) {
  const { leading, title, support, href, loading = false } = props;
  const row = 'flex min-h-11 w-full items-center gap-3 px-3 py-2';
  if (loading) {
    return (
      <li className="list-none" aria-busy="true">
        <div className={row}>
          <span data-skeleton className={`h-6 w-6 shrink-0 ${SKELETON}`} />
          <span className="min-w-0 flex-1 space-y-1.5">
            <span data-skeleton className={`block h-4 w-2/5 ${SKELETON}`} />
            <span data-skeleton className={`block h-3 w-3/5 ${SKELETON}`} />
          </span>
          <span data-skeleton className={`h-4 w-14 shrink-0 ${SKELETON}`} />
          <span className="sr-only">Loading</span>
        </div>
      </li>
    );
  }
  const body = (
    <>
      {leading != null && <span className="shrink-0">{leading}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base text-ink">{title}</span>
        {support != null && <span className="block truncate text-xs text-ink-3">{support}</span>}
      </span>
      {props.figures ? (
        <span className="flex max-w-[55%] shrink-0 flex-col items-end text-right">
          {props.figures.map((item, i) => (
            <span key={i} className="block">
              {item.label && <span className="sr-only">{item.label}: </span>}
              <FigureText figure={item.figure} missing={item.missing} />
            </span>
          ))}
        </span>
      ) : props.rawTrailing != null ? (
        <span className="shrink-0 text-right font-mono text-base tabular-nums text-ink">{props.rawTrailing}</span>
      ) : null}
    </>
  );
  return (
    <li className="list-none">
      {href ? (
        <Link prefetch={false} href={href} className={row}>
          {body}
        </Link>
      ) : (
        <div className={row}>{body}</div>
      )}
    </li>
  );
}
