/** Long enough for a list's prices to arrive; after it the page is the reader's whatever loads. */
const HOLD_MS = 3_000;

/** Keys that move the page or the focus, or send a form. Typing in a box is not one. */
const MOVING_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Tab', 'Enter', 'Escape']);

/** What a reader does to move the page. A scroll is not listened for: the page scrolls itself here. */
const MOVES = ['wheel', 'touchstart', 'pointerdown'] as const;

/**
 * Puts the top of `target` at the top of the page, under the bar its scroll margin leaves room for, and keeps it
 * there while what sits above it is still growing. It lets go at the reader's first wheel, touch, press, moving key
 * or new focus, after three seconds, or when the returned function is called: a reader who has moved is never
 * pulled back.
 *
 * At once, not smoothly: a smooth scroll picks its end when it starts, so it stops short of a target that rows
 * filling in above push further down.
 */
export function holdInView(target: HTMLElement): () => void {
  const align = () => target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  align();

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(align);
  // Every box around it up to the page's own: one with a least height can hold still while its content grows.
  for (let around = target.parentElement; around && around !== document.body; around = around.parentElement) observer?.observe(around);

  const onKey = (event: KeyboardEvent) => {
    if (MOVING_KEYS.has(event.key)) release();
  };
  const timer = window.setTimeout(release, HOLD_MS);
  for (const move of MOVES) window.addEventListener(move, release, { capture: true, passive: true });
  window.addEventListener('focusin', release, true);
  window.addEventListener('keydown', onKey, true);

  function release() {
    observer?.disconnect();
    window.clearTimeout(timer);
    for (const move of MOVES) window.removeEventListener(move, release, true);
    window.removeEventListener('focusin', release, true);
    window.removeEventListener('keydown', onKey, true);
  }
  return release;
}
