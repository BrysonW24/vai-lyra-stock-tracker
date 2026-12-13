import Link from 'next/link';
import type { ReactNode } from 'react';
import { ghostButtonClass, primaryButtonClass, statLabelClass } from '@/lib/ui';

/**
 * The pieces a redesigned screen is made of (lyra-ux/PATTERNS.md "Screen kit"). Fewer words, one
 * main action, and provenance kept to one small line at the bottom.
 */

const BUTTON = 'inline-flex min-h-11 items-center justify-center gap-1.5 text-center';

type ActionProps = { children: ReactNode; quiet?: boolean; className?: string } & (
  | { href: string; onClick?: never; type?: never; disabled?: never }
  | { href?: never; onClick?: () => void; type?: 'button' | 'submit'; disabled?: boolean }
);

/** The one button style: a screen has one primary at most, and anything else is quiet. */
export function Action({ children, quiet = false, className = '', href, onClick, type = 'button', disabled }: ActionProps) {
  const look = `${BUTTON} ${quiet ? ghostButtonClass : primaryButtonClass} disabled:opacity-60 ${className}`;
  return href ? (
    <Link href={href} className={look}>
      {children}
    </Link>
  ) : (
    <button type={type} onClick={onClick} disabled={disabled} className={look}>
      {children}
    </button>
  );
}

const TONE = { up: 'text-positive', down: 'text-negative-soft', flat: 'text-ink-2' } as const;

/** Label, big number, change and one muted line. The caller formats every figure. */
export function HeadlineFigure({
  label,
  value,
  change,
  tone = 'flat',
  note,
}: {
  label: string;
  value: string;
  change?: string;
  tone?: keyof typeof TONE;
  note?: string;
}) {
  return (
    <div>
      <p className={statLabelClass}>{label}</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 font-mono tabular-nums">
        <span className="min-w-0 break-words text-3xl font-semibold leading-none text-ink">{value}</span>
        {change ? <span className={`text-sm font-semibold ${TONE[tone]}`}>{change}</span> : null}
      </p>
      {note ? <p className="mt-1 text-xs text-ink-3">{note}</p> : null}
    </div>
  );
}

/** One thing in a list: its name, its value or state, and at most one muted line under them. */
export function PlainRow({
  name,
  value,
  tone = 'flat',
  second,
  href,
}: {
  name: string;
  value: string;
  tone?: keyof typeof TONE;
  second?: string;
  href?: string;
}) {
  const inside = (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-sm font-semibold text-ink">{name}</span>
        <span className={`shrink-0 font-mono text-sm tabular-nums ${TONE[tone]}`}>{value}</span>
      </span>
      {second ? <span className="mt-0.5 block text-xs text-ink-3">{second}</span> : null}
    </>
  );
  const look = 'flex min-h-11 flex-col justify-center border-b border-line py-1.5 last:border-b-0';
  return (
    <li>
      {href ? (
        <Link href={href} className={`${look} transition hover:bg-panel`}>
          {inside}
        </Link>
      ) : (
        <div className={look}>{inside}</div>
      )}
    </li>
  );
}

/**
 * The one small line at the bottom of a screen: where the figures came from, that this is research,
 * and the single link to how it works. Method and builder talk live behind that link.
 */
export function SourceLine({
  source,
  href = '/account/how-it-works',
  linkLabel = 'How it works',
}: {
  /** Short, no full stop: "Prices: Yahoo Finance, read 9:41pm". */
  source?: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <p className="text-xs leading-relaxed text-ink-3">
      {source ? `${source} · ` : ''}
      {/* No-break spaces: the phrase stays on one line. */}
      {'Research,\u00a0not\u00a0advice'} ·{' '}
      {/* Height by padding with the same margin taken back, so the line does not move. */}
      <Link href={href} className="inline-block py-[calc((44px-1lh)/2)] -my-[calc((44px-1lh)/2)] underline underline-offset-2 hover:text-ink">
        {linkLabel}
      </Link>
    </p>
  );
}
