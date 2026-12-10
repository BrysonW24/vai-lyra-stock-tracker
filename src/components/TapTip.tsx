'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Open/closed for a tap-to-read note. It closes on a second tap, on Escape (focus goes back to the button) and on
 * a press anywhere outside it, so a note never stays open behind something else the reader touched.
 */
function useTapOpen() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (box.current && event.target instanceof Node && !box.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const onKeyDown = (event: { key: string; stopPropagation: () => void }) => {
    if (event.key !== 'Escape' || !open) return;
    event.stopPropagation();
    setOpen(false);
    button.current?.focus();
  };
  return { open, setOpen, box, button, onKeyDown };
}

/**
 * An explanation a phone can read: a hover tooltip (`title=`) never shows on a touch screen, so the words sit behind a
 * tap. The control is 44px, the explanation is 12px text under it, and it closes on a second tap, Escape or a press
 * outside. `overlay` lays the note over the page below the control instead of pushing the layout (for a table header).
 */
export function TapTip({ label, children, className = '', overlay = false }: { label: ReactNode; children: ReactNode; className?: string; overlay?: boolean }) {
  const { open, setOpen, box, button, onKeyDown } = useTapOpen();
  return (
    <span ref={box} onKeyDown={onKeyDown} className={`${overlay ? 'relative inline-block' : 'inline-flex flex-col items-start'} ${className}`}>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-11 min-w-11 items-center gap-1 text-left underline decoration-dotted underline-offset-2"
      >
        {label}
      </button>
      {open && (
        <span
          role="note"
          tabIndex={-1}
          className={`${overlay ? 'absolute left-0 top-full z-20 w-64 rounded-cell border border-line-strong bg-panel p-2 shadow-lg' : 'mt-0.5 block max-w-xs'} text-xs font-normal normal-case leading-snug tracking-normal text-ink-2`}
        >
          {children}
        </span>
      )}
    </span>
  );
}

/** A metric tile whose rule is one tap away: the whole tile is a 44px+ button, the label is not cut, the rule shows under it. */
export function RuleTile({ label, value, tone, rule }: { label: string; value: string; tone: string; rule?: string }) {
  const { open, setOpen, box, button, onKeyDown } = useTapOpen();
  const body = (
    <>
      <span data-tile-label className="block text-xs uppercase leading-tight tracking-[0.08em] text-ink-3">{label}</span>
      <span className={`numeric mt-0.5 block truncate font-mono text-sm font-semibold md:text-base ${tone}`}>{value}</span>
    </>
  );
  if (!rule) return <div className="terminal-panel min-h-11 rounded-cell p-2 text-left">{body}</div>;
  return (
    <div ref={box as React.RefObject<HTMLDivElement>} onKeyDown={onKeyDown} className="terminal-panel rounded-cell">
      <button ref={button} type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="block min-h-11 w-full p-2 text-left">
        {body}
      </button>
      {open && (
        <p role="note" tabIndex={-1} className="border-t border-line px-2 py-1.5 text-xs leading-snug text-ink-2">
          {rule}
        </p>
      )}
    </div>
  );
}
