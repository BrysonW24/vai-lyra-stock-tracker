import { ExternalLink } from 'lucide-react';
import { LocalTime } from '@/components/LocalTime';
import { writtenDay } from '@/lib/local-day';

/** Only a real web address is ever linked: a stored value that is not http(s) is shown as text, never an anchor. */
export function safeSourceUrl(href: string | null | undefined): string | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

interface SourceLinkProps {
  /** Who it came from, in words: "SEC EDGAR", "RBA", "Yahoo Finance". */
  name: string;
  /** The stored address of the page or article it was read from. */
  href: string | null | undefined;
  /** When Lyra read it (ISO). Shown in the reader's own zone. */
  readAt?: string | null;
  /** readAt is a day with no recorded time (a schedule checked that day): say "checked 7 Dec 2026", never a clock time. */
  readDay?: boolean;
  className?: string;
}

/**
 * The one "Source" link for every figure or item that comes from somewhere. A very simple highlighted line:
 * the source's name, when it was read, and it opens the original in a new tab so the reader can see it where
 * it actually is. Same shape and place on every card and row; a 44px target. With no stored address it says
 * so plainly instead of pointing nowhere.
 */
export function SourceLink({ name, href, readAt, readDay = false, className = '' }: SourceLinkProps) {
  const url = safeSourceUrl(href);
  const when = readAt ? (
    <>
      {/* A no-break space, so a wrapped line never opens on the dash (it stays with the name). */}
      {'\u00a0'}
      <span className="text-ink-3">-&nbsp;{readDay ? `checked ${writtenDay(readAt.slice(0, 10))}` : <>read <LocalTime iso={readAt} /></>}</span>
    </>
  ) : null;
  const base = `inline-flex min-h-[44px] items-center gap-1.5 rounded-cell px-2 text-xs leading-snug ${className}`;
  if (!url) {
    return (
      <span className={`${base} text-ink-3`} data-source-link="none">
        Source: {name}{when} (no link stored)
      </span>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      data-source-link="link"
      aria-label={`Source: ${name}. Opens the original in a new tab.`}
      className={`${base} border border-accent-border/60 bg-accent-tint/40 font-medium text-accent transition hover:brightness-110`}
    >
      <span>
        <span>Source: {name}</span>
        {when}
      </span>
      <ExternalLink size={12} aria-hidden="true" className="shrink-0" />
    </a>
  );
}
