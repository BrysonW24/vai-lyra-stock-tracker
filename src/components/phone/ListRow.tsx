import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Phone list row (phone standard section 5): logo or icon, a name over one line of support, and the
 * figures on the right. The whole row is the 44px tap target. At most three data points: the rest
 * goes behind the tap. Rows sit in a `divide-y divide-line` list inside a card.
 */
export function ListRow({
  leading,
  title,
  support,
  trailing,
  href,
  loading = false,
}: {
  leading?: ReactNode;
  title: ReactNode;
  support?: ReactNode;
  trailing?: ReactNode;
  href?: string;
  /** Phone standard 3a: a row whose data has not arrived is a skeleton, not a value. */
  loading?: boolean;
}) {
  if (loading) {
    return (
      <li className="list-none" aria-busy="true">
        <div className="flex min-h-11 w-full items-center gap-3 px-3 py-2">
          <span data-skeleton className="h-6 w-6 shrink-0 animate-pulse rounded bg-well" />
          <span className="min-w-0 flex-1 space-y-1.5">
            <span data-skeleton className="block h-4 w-2/5 animate-pulse rounded bg-well" />
            <span data-skeleton className="block h-3 w-3/5 animate-pulse rounded bg-well" />
          </span>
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
      {trailing != null && <span className="shrink-0 whitespace-nowrap text-right font-mono text-base tabular-nums text-ink">{trailing}</span>}
    </>
  );
  const row = 'flex min-h-11 w-full items-center gap-3 px-3 py-2';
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
