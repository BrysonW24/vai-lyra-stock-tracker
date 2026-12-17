import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { ICON } from '@/components/ScreenKit';
import { moreHref, type MorePanel } from '@/lib/ticker-more';

/**
 * One row of the More about screen. The row is a link that opens or shuts its own panel by changing the
 * address, so the panel's data is read only once it is open and the row works without script. The panel
 * keeps its own words, figures, source line and states.
 */
export function MoreRow({
  id,
  name,
  line,
  symbol,
  open,
  view,
  tone = 'flat',
  children,
}: {
  id: MorePanel;
  name: string;
  line: string;
  symbol: string;
  open: readonly MorePanel[];
  view?: string;
  /** A row whose read failed says so in its line. */
  tone?: 'flat' | 'trouble';
  children?: ReactNode;
}) {
  const isOpen = open.includes(id);
  const Chevron = isOpen ? ChevronDown : ChevronRight;
  return (
    <li className="border-b border-line last:border-b-0" data-testid={`more-row-${id}`}>
      <Link
        href={moreHref(symbol, open, id, view)}
        scroll={false}
        prefetch={false}
        aria-expanded={isOpen}
        className="flex min-h-[52px] items-center gap-3 py-1.5 transition hover:bg-panel"
      >
        <span className="flex min-w-0 flex-1 flex-col justify-center">
          <span className="break-words text-sm font-semibold text-ink">{name}</span>
          <span className={`mt-0.5 block break-words text-xs ${tone === 'trouble' ? 'text-negative' : 'text-ink-3'}`}>{line}</span>
        </span>
        <Chevron aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
      </Link>
      {isOpen ? <div className="pb-3 pt-1">{children}</div> : null}
    </li>
  );
}
