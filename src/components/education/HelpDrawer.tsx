'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, HelpCircle } from 'lucide-react';
import { Sheet } from '@/components/ScreenKitForms';
import { getModule, getModuleHref } from '@/lib/education';

export interface HelpTerm {
  /** The jargon as it appears on screen, e.g. "Form 4", "btl", "13F". */
  term: string;
  /** Plain-English definition for this space. */
  what: string;
  /** Optional education module id - adds a "Learn more" deep-link when set. */
  moduleId?: string;
}

interface HelpDrawerProps {
  /** Drawer heading, e.g. "What the terms mean". */
  title: string;
  /** One-line subtitle under the heading. */
  subtitle?: string;
  /** Intro paragraph above the glossary. */
  intro?: string;
  /** The glossary - each row defines one piece of jargon for this space. */
  terms: HelpTerm[];
  /** Optional research-only footnote. Defaults to the standard disclaimer. */
  footnote?: string;
  /** Accessible label for the trigger. Defaults to the title. */
  ariaLabel?: string;
}

/** True on every page the drawer serves: it says nothing about where a figure comes from. */
const DEFAULT_FOOTNOTE = ['Lyra shows structure and evidence, never a buy or sell instruction.', 'Research only.'];

/**
 * Reusable "?" glossary for an analytical space (help-drawer-kit-look-v1.html): a small info button opens the kit
 * sheet, from the bottom on a phone and down the right edge from 768px up with the page still in view. It defines
 * the space's jargon, with a per-term "Learn more" link into /education?module=<id> wherever a lesson exists.
 * Escape closes it and focus goes back to the "?" that opened it. The title is the only "what the terms mean" line.
 */
export function HelpDrawer({ title, subtitle, intro, terms, footnote, ariaLabel }: HelpDrawerProps) {
  const [open, setOpen] = useState(false);
  // Portalled to <body> so a card with a backdrop-filter or transform around the "?" cannot trap the fixed sheet.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Safari does not focus a button on click, so the "?" is named here as the place focus returns to.
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={ariaLabel ?? title}
        title={ariaLabel ?? title}
        className="-m-[12.625px] group grid h-11 w-11 shrink-0 place-items-center text-ink-3 transition hover:text-ink max-md:-m-2"
      >
        {/* The button is a 44px target everywhere (row 605); the ring it draws is 19px, 28px on a phone,
            and the negative margin keeps the row the height it was. */}
        <span className="grid h-5 w-5 place-items-center rounded-full border border-line-strong transition group-hover:border-line-hair max-md:h-[28px] max-md:w-[28px]">
          <HelpCircle size={12} />
        </span>
      </button>

      {mounted
        ? createPortal(
            <Sheet open={open} title={title} onClose={close} wide="side">
              <div className="space-y-3">
                {subtitle ? <p className="-mt-2 text-xs text-ink-3">{subtitle}</p> : null}
                {intro ? <p className="text-sub text-ink-2">{intro}</p> : null}
                <ul className="space-y-2">
                  {terms.map((t) => {
                    const moduleEntry = t.moduleId ? getModule(t.moduleId) : undefined;
                    return (
                      <li key={t.term} className="rounded-cell border border-line bg-ground px-3 py-2.5">
                        <span className="inline-block rounded-lg border border-line-strong bg-panel px-2 py-0.5 font-mono text-xs text-ink-2">{t.term}</span>
                        <p className="mt-1.5 text-sub leading-snug text-ink-2">{t.what}</p>
                        {moduleEntry && t.moduleId && (
                          <Link
                            href={getModuleHref(t.moduleId)}
                            className="inline-flex min-h-11 items-center gap-1 text-sub font-medium text-blue-info hover:underline"
                          >
                            Learn more <ArrowUpRight size={12} aria-hidden />
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <p className="rounded-cell border border-line bg-ground px-3 py-2.5 text-xs leading-snug text-ink-3">
                  {footnote ? footnote : DEFAULT_FOOTNOTE.map((line) => <span className="block" key={line}>{line}</span>)}
                </p>
              </div>
            </Sheet>,
            document.body,
          )
        : null}
    </>
  );
}
