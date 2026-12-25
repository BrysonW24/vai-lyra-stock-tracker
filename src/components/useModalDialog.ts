'use client';

import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { containFocus, focusableWithin, isTopDialog, registerDialog } from '@/lib/focus-trap';

interface ModalDialogOptions {
  /** Whether the dialog is on screen. Everything below runs only while it is. */
  open: boolean;
  /** The element Tab must stay inside. Leave a click-away backdrop outside it. */
  container: RefObject<HTMLElement | null>;
  /** Where focus lands on open. Defaults to the first control inside the container. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Called on Escape. May step back a level instead of closing. */
  onEscape: () => void;
}

/**
 * The page's right padding with its scroll bar's room added, or null where the bar takes no room: on a phone, whose bar
 * lies over the page, and under a panel that is already open.
 */
function roomForTheBar(): string | null {
  if (typeof window === 'undefined') return null;
  const shown = document.documentElement.clientWidth;
  const bar = shown > 0 ? window.innerWidth - shown : 0;
  return bar > 0 ? `${parseFloat(getComputedStyle(document.body).paddingRight || '0') + bar}px` : null;
}

/**
 * The keyboard contract every panel that covers the page shares (audit V4-156, V4-159), lifted
 * from the Ask Lyra drawer so it cannot drift between panels:
 *  - focus moves into the panel when it opens, and goes back to the control that opened it;
 *  - Tab and Shift+Tab stay inside the panel;
 *  - Escape is offered to the panel on top only;
 *  - the page behind stops scrolling, and does not move: where its scroll bar takes up room, that room is kept.
 * The panel still owns its own markup: role="dialog", aria-modal and a name.
 */
export function useModalDialog({ open, container, initialFocus, onEscape }: ModalDialogOptions): void {
  // Read through a ref so a new callback each render does not re-run the lifecycle and
  // re-capture a control inside the panel as the place to return focus to.
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;
  // Measured as the panel is asked for, before it is on the page. Measured once it is there, the page is laid out with the
  // panel's cover beside the bar, and Safari's engine then leaves that cover 8px short each way when the bar goes: a strip
  // of page undimmed (measured on GitHub, 25 Dec 2026, with and without the room added).
  const room = useMemo(() => (open ? roomForTheBar() : null), [open]);

  useEffect(() => {
    if (!open) return;
    const panel = container.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    (initialFocus?.current ?? (panel ? focusableWithin(panel)[0] : undefined))?.focus();
    const unregister = panel ? registerDialog(panel) : undefined;
    const { overflow: previousOverflow, paddingRight: previousPadding } = document.body.style;
    // Nothing about the page is read from here until the bar has gone: see `room`.
    if (room) document.body.style.paddingRight = room;
    document.body.style.overflow = 'hidden';

    const onKey = (event: KeyboardEvent) => {
      const current = container.current;
      if (event.key === 'Escape' && (!current || isTopDialog(current))) onEscapeRef.current();
      containFocus(current, event);
    };
    document.addEventListener('keydown', onKey);

    return () => {
      document.removeEventListener('keydown', onKey);
      unregister?.();
      document.body.style.overflow = previousOverflow;
      if (room) document.body.style.paddingRight = previousPadding;
      opener?.focus?.();
    };
    // The refs are stable; only `open` starts and ends the lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}
