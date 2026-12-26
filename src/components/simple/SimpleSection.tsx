import Link from 'next/link';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { ICON, IconTile } from '@/components/ScreenKit';
import type { ReactNode } from 'react';

/**
 * The card a Home widget sits in: one header row (icon tile in its group colour, the name, at most
 * one short line, and an arrow when it opens a page), then a few rows. A block with nothing real to
 * show says so; it never fills space.
 */
export function SimpleSection({
  title,
  icon,
  group = 'desk',
  sub,
  href,
  onOpen,
  linkLabel,
  action,
  chip,
  label,
  children,
  bare = false,
  rows = false,
  expandable = false,
}: {
  title: string;
  icon?: LucideIcon;
  /** Which Explore group the widget belongs to: it colours the icon tile, never a status. */
  group?: 'desk' | 'discover' | 'research' | 'practice' | 'learn';
  /** A few words under the title. A node only for words that go when the thing they name does. */
  sub?: ReactNode;
  /** Where the arrow goes. Omit for a block with no deeper surface. */
  href?: string;
  /** For a widget that opens something on this page (Ask): the whole header row is the button. */
  onOpen?: () => void;
  linkLabel?: string;
  /** A small button at the end of the header row, for a block with no arrow (Try again). */
  action?: ReactNode;
  /** Status chip beside the title (Live). */
  chip?: ReactNode;
  /** The one Example / Sample / Stale label, directly under the title and above the figures. */
  label?: ReactNode;
  /** Leave out for a widget that is one line: its name and `sub`. */
  children?: ReactNode;
  /** The body draws its own edge and padding (a kit piece such as the mover pair). */
  bare?: boolean;
  /** Ticker rows carry their own vertical padding and full-width dividers. */
  rows?: boolean;
  /** Tap the title to see saved names. The separate arrow still opens the full page. */
  expandable?: boolean;
}) {
  const heading = (
    <>
      {icon ? <IconTile icon={icon} group={group} /> : null}
      <div className="min-w-0 flex-1 py-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-body font-semibold leading-[1.4] text-ink">{title}</h2>
          {chip}
        </div>
        {sub ? <p className="text-xs text-ink-3">{sub}</p> : null}
      </div>
    </>
  );
  const arrowClass = `grid min-h-11 min-w-11 shrink-0 place-items-center text-ink-3 transition hover:text-ink ${expandable ? 'absolute right-[2px] top-1' : chip ? '' : 'after:absolute after:inset-0'}`;
  const mark = (
    <>
      <ChevronRight size={ICON.small} strokeWidth={ICON.stroke} aria-hidden />
      <span className="sr-only">{linkLabel ?? 'See all'}</span>
    </>
  );
  const arrow = href ? (
    <Link href={href} title={linkLabel ?? 'See all'} className={arrowClass}>
      {mark}
    </Link>
  ) : onOpen ? (
    <button type="button" onClick={onOpen} className={arrowClass}>
      {mark}
    </button>
  ) : null;
  const body = bare ? children : (children || label) && (
    <div className={rows ? 'px-[16px] [&>ul]:-mx-[16px] [&>ul>li]:px-[16px]' : 'px-[16px] py-2'}>
      {label}
      {children}
    </div>
  );
  // Insets in px: the root font is 15px, so rem spacing would draw 15 where home.html draws 16.
  const header = 'flex min-h-[52px] items-center gap-3 pl-[16px]';
  return (
    <section className="terminal-panel relative overflow-hidden rounded-panel">
      {expandable ? (
        <>
          <details>
            <summary className={`${header} cursor-pointer list-none pr-[46px] [&::-webkit-details-marker]:hidden`}>
              {heading}
            </summary>
            <div className="border-t border-line">{body}</div>
          </details>
          {arrow}
        </>
      ) : (
        <>
          <div className={`${header} relative pr-[2px] ${(children || label) && !bare ? 'border-b border-line' : ''}`}>
            {heading}
            {arrow}
            {action ? <div className="shrink-0 pr-[14px]">{action}</div> : null}
          </div>
          {body}
        </>
      )}
    </section>
  );
}

/** The honest empty state. Says what is missing and what would fill it - never filler. */
export function SimpleEmpty({ children }: { children: ReactNode }) {
  return <p className="py-1 text-base leading-relaxed text-ink-2">{children}</p>;
}

/** A status chip, same contract as the rest of the app (live renders nothing). */
export function SimpleChip({ tone = 'sample', children }: { tone?: 'sample' | 'live'; children: ReactNode }) {
  return (
    <span
      className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium uppercase tracking-[0.1em] ${
        tone === 'live'
          ? 'border-positive/40 bg-positive-tint text-positive'
          : 'border-accent-border bg-accent-tint text-accent'
      }`}
    >
      {children}
    </span>
  );
}
