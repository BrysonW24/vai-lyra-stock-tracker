'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { relativeTime } from '@/lib/format';
import { figureSourceText, type FigureSourceText } from '@/lib/figures/sources';

interface FigureSourceProps {
  /** An id in the figure register that has an entry in FIGURE_SOURCES. */
  id: string;
  /** The available data timestamp (ISO). This can be a market-bar timestamp or the time of a snapshot. */
  asOf?: string | null;
  /** True when the figure is sample data, not read from a market source. */
  sample?: boolean;
  /** What the figure is called, for the button's label. */
  label: string;
  sourceText?: FigureSourceText;
  /** Use a viewport note inside clipped cards and scrollable tables. */
  fixed?: boolean;
  /** A standalone touch target outside dense table cells. */
  large?: boolean;
}

/**
 * Tap a figure's "i" to see where it comes from, how it is worked out and when it was read (row 521, D1).
 * The words come from the figure register's plain-language entries; the frontend explains, it never recomputes.
 */
export function FigureSource({ id, asOf, sample = false, label, sourceText, fixed = false, large = false }: FigureSourceProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const text = sourceText ?? figureSourceText(id);
  if (!text) return null;
  const disclosure = (
    <>
      <span className={`${fixed ? 'z-[55]' : 'z-40'} fixed inset-0`} onClick={() => setOpen(false)} aria-hidden />
      <span role="note" className={`${fixed ? 'fixed left-1/2 top-1/2 z-[60] max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2' : 'absolute right-0 top-5 z-50'} block w-64 rounded-cell border border-line-strong bg-chrome p-2.5 text-left font-sans normal-case tracking-normal shadow-2xl`}>
        {sample ? (
          <span className="block text-[11px] leading-snug text-ink-2">Sample figure: not read from a market source.</span>
        ) : (
          <>
            <span className="block text-[11px] leading-snug text-ink-2"><span className="font-semibold text-ink">Source.</span> {text.source}</span>
            <span className="mt-1 block text-[11px] leading-snug text-ink-2"><span className="font-semibold text-ink">How.</span> {text.how}</span>
            <span className="mt-1 block text-[11px] leading-snug text-ink-2"><span className="font-semibold text-ink">Age.</span> {text.age}</span>
            {asOf ? <span className="mt-1 block text-[11px] leading-snug text-ink-2"><span className="font-semibold text-ink">Data time.</span> {relativeTime(asOf)}</span> : null}
          </>
        )}
      </span>
    </>
  );
  return (
    <span className="relative inline-flex">
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={`Where ${label} comes from`}
        aria-expanded={open}
        // The small mark stays a 16px circle; the button around it is a 44px box, as MetricHelp's "?" is.
        // The negative margin, (44 - 16) / 2, gives the space back so the label beside it does not move.
        className={large
          ? 'grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line-strong text-ink-3 transition hover:border-line-hair hover:text-ink'
          : 'group -m-[14px] grid h-11 w-11 shrink-0 place-items-center text-ink-3 transition hover:text-ink'}
      >
        {large ? (
          <Info size={16} />
        ) : (
          <span className="grid h-4 w-4 place-items-center rounded-full border border-line-strong group-hover:border-line-hair">
            <Info size={10} />
          </span>
        )}
      </button>
      {open && (fixed ? createPortal(disclosure, document.body) : disclosure)}
    </span>
  );
}
