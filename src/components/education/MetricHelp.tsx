'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, HelpCircle } from 'lucide-react';
import { getModule, getModuleHref } from '@/lib/education';

/** Tip width in px (w-60), and the gap kept from the screen edge. */
const TIP_WIDTH = 240;
const EDGE_GAP = 12;

/** Whether a tip opening to the right of this "?" ends inside the screen. */
function fitsToTheRight(trigger: HTMLElement | null): boolean {
  if (!trigger || typeof window === 'undefined') return true;
  return trigger.getBoundingClientRect().left + TIP_WIDTH <= window.innerWidth - EDGE_GAP;
}

interface MetricHelpProps {
  /** Education module id - pulls the canonical definition so copy never drifts. */
  moduleId: string;
  /** Override the help text (e.g. the SignalDrawer HELP map). Falls back to the module definition. */
  text?: string;
  /** Override the deep-link label. Defaults to the module title. */
  label?: string;
  /** Visual size of the trigger glyph. */
  size?: number;
}

/**
 * Tap-to-reveal inline metric explainer. A tiny "?" glyph next to a jargon label that
 * pops a compact definition and a "Learn more" deep-link into /education/topics/<id>.
 * Content comes from EDUCATION_MODULES (or an explicit override) so it can never drift
 * from the academy. Frontend explains - it never recomputes a trading number.
 */
export function MetricHelp({ moduleId, text, label, size = 12 }: MetricHelpProps) {
  const [open, setOpen] = useState(false);
  // Which edge the tip hangs from. It opens under the "?" and runs right; with no room on the right
  // it hangs from the "?" and runs left, so a tip never leaves the screen (audit V4-118).
  const [alignRight, setAlignRight] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Escape closes the tip and puts focus back on its "?" (audit V4-117, V4-158). The tip is not a
  // dialog - it covers nothing and Tab walks through it - so it does not trap focus.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  const moduleEntry = getModule(moduleId);
  const body = text ?? moduleEntry?.definition;
  const linkLabel = label ?? moduleEntry?.title ?? 'Learn more';

  if (!body) return null;

  return (
    <span className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (!open) setAlignRight(!fitsToTheRight(triggerRef.current));
          setOpen((value) => !value);
        }}
        aria-label={`What is ${linkLabel}`}
        aria-expanded={open}
        title={body}
        // The drawn "?" stays small; the button around it is a 44px box (audit V4-117, row 597). The
        // root is 15px, so p-3.5 came to 41px; h-11/w-11 are pinned to 44px. The negative margin,
        // (44 - 15) / 2, gives the space back, so the label beside it does not move.
        className="-m-[14.5px] grid h-11 w-11 shrink-0 place-items-center text-ink-3 transition hover:text-ink"
      >
        <span className="grid h-4 w-4 place-items-center rounded-full border border-line-strong">
          <HelpCircle size={size} />
        </span>
      </button>

      {/* normal-case and tracking-normal: a tip opened from an uppercase, spaced heading must not
          inherit that look (audit V4-118 saw a strip of capital letters). */}
      {open && (
        <>
          <span className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden />
          <span
            data-metric-tip
            data-align={alignRight ? 'right' : 'left'}
            className={`absolute top-7 z-50 block w-60 max-w-[calc(100vw-1.5rem)] rounded-cell border border-line-strong bg-chrome p-2.5 text-left normal-case tracking-normal shadow-2xl ${alignRight ? 'right-0' : 'left-0'}`}
          >
            <span className="block text-xs leading-snug text-ink-2">{body}</span>
            {!text && moduleEntry && <>
              <span className="mt-1 block text-xs leading-snug text-ink-2"><strong className="block">Why it matters</strong><span className="block">{moduleEntry.whyItMatters}</span></span>
              {moduleEntry.limitations && <span className="mt-1 block text-xs leading-snug text-ink-2"><strong className="block">Limits</strong><span className="block">{moduleEntry.limitations}</span></span>}
            </>}
            <Link
              href={getModuleHref(moduleId)}
              className="mt-1.5 inline-flex min-h-11 items-center gap-1 font-mono text-xs uppercase tracking-[0.1em] text-blue-info transition hover:text-blue-focus"
            >
              Learn more <ArrowUpRight size={11} />
            </Link>
          </span>
        </>
      )}
    </span>
  );
}
