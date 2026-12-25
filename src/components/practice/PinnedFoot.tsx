'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';

/** Room left between a box and the pinned part. */
const GAP = 8;

/** How much of the bottom of the screen a phone's keyboard covers. 0 with none open, or when the page is pinched. */
function useKeyboard(typing: boolean): number {
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!typing || !view) return setCovered(0);
    const read = () => setCovered(view.scale > 1.05 ? 0 : Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)));
    read();
    view.addEventListener('resize', read);
    view.addEventListener('scroll', read);
    return () => {
      view.removeEventListener('resize', read);
      view.removeEventListener('scroll', read);
    };
  }, [typing]);
  return covered;
}

/**
 * The body of a kit `Sheet` whose last part stays in view while the rest scrolls behind it: the total and its
 * button. It covers the sheet's own bottom padding, sits above a phone's keyboard, and anything given to `clear`,
 * or a box that is focused, is scrolled until none of it is behind.
 */
export function PinnedFoot({ children, foot, clear }: { children: ReactNode; foot: ReactNode; /** Scrolled into view when it appears. */ clear?: { part: RefObject<HTMLElement | null>; when: unknown } }) {
  const [typing, setTyping] = useState(false);
  const pinned = useRef<HTMLDivElement>(null);
  const box = useRef<Element | null>(null);
  const covered = useKeyboard(typing);

  const show = useCallback((part: Element | null) => {
    const sheet = pinned.current?.closest('[role="dialog"]');
    if (!part || !sheet || !pinned.current) return;
    const [at, foot, edge] = [part.getBoundingClientRect(), pinned.current.getBoundingClientRect(), sheet.getBoundingClientRect()];
    const under = at.bottom + GAP - foot.top;
    const over = edge.top + GAP - at.top;
    if (under > 0) sheet.scrollTop += under;
    else if (over > 0) sheet.scrollTop -= over;
  }, []);

  useEffect(() => {
    if (typing) show(box.current);
  }, [typing, covered, show]);
  const when = clear?.when;
  useEffect(() => {
    if (when) show(clear?.part.current ?? null);
    // Only when it appears: a person who has scrolled away since is left where they are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [when, show]);

  return (
    <div
      className="pb-[var(--covered)] [--sheet-pad:max(1rem,env(safe-area-inset-bottom))]"
      style={{ '--covered': `${covered}px` } as CSSProperties}
      onFocus={(event) => {
        if (!(event.target instanceof HTMLInputElement) || event.target.type === 'radio') return;
        // The whole field, so its label above and what is wrong with it below are in view too.
        box.current = event.target.closest('[data-field]') ?? event.target;
        setTyping(true);
        requestAnimationFrame(() => show(box.current));
      }}
      onBlur={() => setTyping(false)}
    >
      <div className="space-y-3">{children}</div>
      <div
        ref={pinned}
        data-pinned
        className="sticky bottom-[calc(var(--covered)-var(--sheet-pad))] z-10 -mx-4 mt-3 -mb-[var(--sheet-pad)] space-y-2 border-t border-line bg-panel px-4 pb-[var(--sheet-pad)] pt-3"
      >
        {foot}
      </div>
    </div>
  );
}
