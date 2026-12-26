'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';

/** Room left between a box and the pinned part. */
const GAP = 8;

const NO_KEYBOARD = { covered: 0, height: 0 };

/**
 * A phone's keyboard: how much of the bottom of the page it covers, and how tall it is. The two differ while Safari has
 * slid its view down over the page: less of the page's foot is covered then, by a keyboard that is as tall as before.
 * Both are 0 with none open, or when the page is pinched.
 */
export function useKeyboardSize(typing: boolean): { covered: number; height: number } {
  const [size, setSize] = useState(NO_KEYBOARD);
  useEffect(() => {
    const view = window.visualViewport;
    if (!typing || !view) return setSize(NO_KEYBOARD);
    const read = () => {
      const pinched = view.scale > 1.05;
      const height = pinched ? 0 : Math.max(0, Math.round(window.innerHeight - view.height));
      const covered = pinched ? 0 : Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop));
      setSize((now) => (now.covered === covered && now.height === height ? now : { covered, height }));
    };
    read();
    view.addEventListener('resize', read);
    view.addEventListener('scroll', read);
    return () => {
      view.removeEventListener('resize', read);
      view.removeEventListener('scroll', read);
    };
  }, [typing]);
  return size;
}

/** How much of the bottom of the screen a phone's keyboard covers. 0 with none open, or when the page is pinched. */
export function useKeyboard(typing: boolean): number {
  return useKeyboardSize(typing).covered;
}

/**
 * The body of a kit `Sheet` whose last part stays in view while the rest scrolls behind it: the total and its
 * button. It covers the sheet's own bottom padding, sits above a phone's keyboard, and anything given to `clear`,
 * or a box that is focused, is scrolled until none of it is behind, and again when that box grows, as it may when it is left.
 */
export function PinnedFoot({ children, foot, clear }: { children: ReactNode; foot: ReactNode; /** Scrolled into view when it appears. */ clear?: { part: RefObject<HTMLElement | null>; when: unknown } }) {
  /** The field being typed in, or null. */
  const [field, setField] = useState<Element | null>(null);
  const pinned = useRef<HTMLDivElement>(null);
  const covered = useKeyboard(field !== null);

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
    if (!field) return;
    show(field);
    // What is wrong with it appears under the box as it is typed in, and makes the field taller.
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => show(field));
    watch.observe(field);
    return () => watch.disconnect();
  }, [field, covered, show]);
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
        const part = event.target.closest('[data-field]') ?? event.target;
        setField(part);
        requestAnimationFrame(() => show(part));
      }}
      onBlur={(event) => {
        setField(null);
        // Leaving a box can be what brings up the words under it, and nothing is watching its size by then.
        const left = event.target.closest('[data-field]');
        if (!left) return;
        const before = left.getBoundingClientRect().height;
        requestAnimationFrame(() => {
          if (left.isConnected && left.getBoundingClientRect().height > before) show(left);
        });
      }}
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
