'use client';

import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Sheet } from '@/components/ScreenKitForms';

/**
 * A picture card that opens its words one tap deeper, in the kit's sheet. The sheet's content is
 * mounted only while it is open, so a picture inside it is fetched only when someone asks for it.
 * The sheet is drawn at the page root: a frosted card (backdrop-filter) would otherwise hold a fixed
 * sheet inside itself.
 */
export function OpensSheet({
  title,
  label,
  className = '',
  children,
  sheet,
}: {
  /** The sheet's heading. */
  title: string;
  /** What the button does, for a screen reader, when the card's own words do not say it. */
  label?: string;
  className?: string;
  children: ReactNode;
  sheet: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={label} onClick={() => setOpen(true)} className={`cursor-pointer text-left transition hover:brightness-[1.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E63FF] ${className}`}>
        {children}
      </button>
      {open
        ? createPortal(
            <Sheet open title={title} onClose={() => setOpen(false)}>
              {sheet}
            </Sheet>,
            document.body,
          )
        : null}
    </>
  );
}
