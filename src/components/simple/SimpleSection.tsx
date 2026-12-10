import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * One block of Simple view. Deliberately the OPPOSITE of the dense default: generous
 * spacing, readable type, a plain heading, a few rows, and exactly one quiet way deeper.
 * No charts, no carousels, no sliders - the three things the founder named as noise
 * (2026-09-09). If a block has nothing real to show it says so; it never fills space.
 *
 * Phone standard: section title and body at 15px, support at 13px, nothing under 12px, and the
 * "see all" link is a 44px tap target (sections 1 and 3).
 */
export function SimpleSection({
  title,
  hint,
  href,
  linkLabel,
  chip,
  label,
  children,
}: {
  title: string;
  /** One plain-English line under the title. Says what this is, not how it works. */
  hint?: string;
  /** Where "see all" goes. Omit for a block with no deeper surface. */
  href?: string;
  linkLabel?: string;
  /** Status chip beside the title (Live). */
  chip?: ReactNode;
  /** The one Example / Sample / Stale label, directly under the title and above the figures. */
  label?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="terminal-panel overflow-hidden rounded-panel">
      <div className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2 py-1.5">
          <h2 className="text-base font-semibold leading-snug text-ink-title">{title}</h2>
          {chip}
        </div>
        {href && (
          <Link
            href={href}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-medium text-ink-2 transition hover:text-accent"
          >
            {linkLabel ?? 'See all'} <ArrowRight size={14} aria-hidden />
          </Link>
        )}
      </div>
      {hint && <p className="px-4 pt-3 text-sm leading-relaxed text-ink-2">{hint}</p>}
      <div className="px-4 py-3">
        {label}
        {children}
      </div>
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
