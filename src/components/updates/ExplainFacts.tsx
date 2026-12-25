'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles } from 'lucide-react';
import { AiGeneratedLabel } from '@/components/AiGeneratedLabel';
import { Action, kitLabelClass, TextAction } from '@/components/ScreenKit';
import { EXPLAINED_SLOT_ID } from '@/lib/updates/explained-slot';
import { panelClass } from '@/lib/ui';

/**
 * The one explanation on Updates, behind "Explain these facts" (updates-one-read-b-v3.html). It is the
 * published read's own commentary: written once from the same stored figures the page draws, and
 * checked against the engine before it was published. Pressing the button asks no model and sends
 * nothing. The card opens at the top of the page, above the pulse, as drawn.
 */
export function ExplainFacts({ sentences }: { sentences: string[] }) {
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    setSlot(document.getElementById(EXPLAINED_SLOT_ID));
  }, []);
  useEffect(() => {
    if (!open) return;
    card.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView?.({ block: 'start' });
  }, [open]);

  if (sentences.length === 0) return null;
  return (
    <>
      {open && slot
        ? createPortal(
            <section ref={card} tabIndex={-1} aria-label="Checked explanation" className={`${panelClass} scroll-mt-[72px] space-y-[8px] p-[16px] outline-none`}>
              <h2 className={kitLabelClass}>Checked explanation</h2>
              <AiGeneratedLabel size={12} />
              {/* One sentence a line. */}
              <p className="text-body leading-snug text-ink">
                {sentences.map((sentence, index) => (
                  <span key={index} className="block text-pretty">{sentence}</span>
                ))}
              </p>
              <p className="text-xs text-ink-3">Your holdings and watchlist were not sent</p>
              <TextAction label="How it works" href="/account/how-it-works" />
            </section>,
            slot,
          )
        : null}
      {!open && (
        <Action block onClick={() => setOpen(true)}>
          <Sparkles aria-hidden size={16} strokeWidth={1.75} />
          Explain these facts
        </Action>
      )}
    </>
  );
}
