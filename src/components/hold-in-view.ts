/** Long enough for a page's late cards and prices to arrive; after it the page is the reader's whatever loads. */
const HOLD_MS = 3_000;

/** Keys that move the page or the focus, or send a form. Typing in a box is not one. */
const MOVING_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Tab', 'Enter', 'Escape']);

/** What a reader does to move the page. A scroll is not listened for: the page scrolls itself here. */
const MOVES = ['wheel', 'touchstart', 'pointerdown'] as const;

/**
 * Where the target goes: a side of the page, as `scrollIntoView` names them ('start' is under the bar its scroll
 * margin leaves room for), or its top's distance in pixels from the top of the screen, to put a row back where it was.
 */
export type HeldPlace = ScrollLogicalPosition | number;

function put(target: HTMLElement, place: HeldPlace) {
  if (typeof place === 'string') target.scrollIntoView?.({ block: place, behavior: 'instant' });
  else document.documentElement.scrollBy?.({ top: target.getBoundingClientRect().top - place, behavior: 'instant' });
}

/**
 * Brings `target` into view and keeps it there while the page around it is still growing, for any screen that
 * scrolls to something with late cards, rows or lines above it. It watches heights, so it does not matter what
 * arrives late: prices, an account's alerts line, a card in place of its outline.
 *
 * It lets go at the reader's first wheel, touch, press, moving key or new focus, after three seconds, or when the
 * returned function is called: a reader who has moved is never pulled back. So give a control its focus before this,
 * with `preventScroll`, and return this from the effect that calls it, which ends one hold before the next.
 *
 * At once, not smoothly: a smooth scroll picks its end when it starts, so it stops short of a target that is then
 * pushed further down.
 */
export function holdInView(target: HTMLElement, place: HeldPlace = 'start'): () => void {
  const align = () => put(target, place);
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
