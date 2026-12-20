'use client';

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';

/*
 * Whether Home's setup row is on screen with a gradient button of its own. Revision 3's First day
 * gives that button ("Add what you own") the screen's one gradient, and the Telegram card's button
 * turns quiet beside it. The row decides for itself what to draw; this only watches the slot it draws
 * into, so the two can never disagree, and a row with no gradient button leaves Telegram's in place.
 */
let primary = false;
const listeners = new Set<() => void>();

/** The kit's one primary button carries the Lyra gradient (brandButtonClass in src/lib/ui.ts). */
const GRADIENT = '[class*="lyra-brand-gradient"]';

function publish(next: boolean) {
  if (primary === next) return;
  primary = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True while the setup row on Home shows a gradient button. False on the server and before the row has drawn. */
export function useSetupRowPrimary(): boolean {
  return useSyncExternalStore(subscribe, () => primary, () => false);
}

/** Wraps the setup row on Home and reports whether it drew a gradient button. Takes no room when it is empty. */
export function SetupRowSlot({ children }: { children: ReactNode }) {
  const slot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = slot.current;
    if (!element) return;
    const read = () => publish(element.querySelector(GRADIENT) !== null);
    read();
    const watch = new MutationObserver(read);
    watch.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    return () => {
      watch.disconnect();
      publish(false);
    };
  }, []);
  return (
    <div ref={slot} data-setup-row-slot className="empty:hidden">
      {children}
    </div>
  );
}
