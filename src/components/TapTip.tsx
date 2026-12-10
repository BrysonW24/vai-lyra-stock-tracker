'use client';

import { useState, type ReactNode } from 'react';

/**
 * An explanation a phone can read: a hover tooltip (`title=`) never shows on a touch screen, so the words sit behind a
 * tap. The control is 44px, the explanation is 12px text under it, and it closes on a second tap.
 */
export function TapTip({ label, children, className = '' }: { label: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className={`inline-flex flex-col items-start ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-11 min-w-11 items-center gap-1 text-left underline decoration-dotted underline-offset-2"
      >
        {label}
      </button>
      {open && (
        <span role="note" className="mt-0.5 block max-w-xs text-xs font-normal normal-case leading-snug tracking-normal text-ink-2">
          {children}
        </span>
      )}
    </span>
  );
}

/** A metric tile whose rule is one tap away: the whole tile is a 44px+ button, the label is not cut, the rule shows under it. */
export function RuleTile({ label, value, tone, rule }: { label: string; value: string; tone: string; rule?: string }) {
  const [open, setOpen] = useState(false);
  const body = (
    <>
      <span className="block text-xs uppercase leading-tight tracking-[0.08em] text-ink-3">{label}</span>
      <span className={`numeric mt-0.5 block truncate font-mono text-sm font-semibold md:text-base ${tone}`}>{value}</span>
    </>
  );
  if (!rule) return <div className="terminal-panel min-h-11 rounded-cell p-2 text-left">{body}</div>;
  return (
    <div className="terminal-panel rounded-cell">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="block min-h-11 w-full p-2 text-left">
        {body}
      </button>
      {open && (
        <p role="note" className="border-t border-line px-2 py-1.5 text-xs leading-snug text-ink-2">
          {rule}
        </p>
      )}
    </div>
  );
}
