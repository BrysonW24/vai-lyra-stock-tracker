/**
 * Tab-cycle containment for modal overlays (drawers, sheets). Call from a keydown
 * listener while the overlay is open: Tab past the last focusable wraps to the first,
 * Shift+Tab before the first wraps to the last, and focus that escaped the container
 * (or sits on <body>) is pulled back in. Pure DOM, no React dependency, shared by
 * DetailDrawer / ChatWidget / InvestigationDrawerStack so the behavior cannot drift.
 * New panels should use `useModalDialog` (src/components/useModalDialog.ts), which wraps this.
 */

// Stack of open dialogs. Only the TOP-MOST registered dialog contains focus, so two
// overlapping overlays (e.g. an investigation drawer under the feedback sheet) never
// fight over Tab - each dialog registers on open and unregisters on close.
const dialogStack: HTMLElement[] = [];

export function registerDialog(el: HTMLElement): () => void {
  dialogStack.push(el);
  return () => {
    const i = dialogStack.lastIndexOf(el);
    if (i >= 0) dialogStack.splice(i, 1);
  };
}

export function isTopDialog(el: HTMLElement): boolean {
  if (dialogStack.length === 0) return true; // untracked container, nothing to defer to
  if (!dialogStack.includes(el)) return false; // a registered dialog is above this one
  return dialogStack[dialogStack.length - 1] === el;
}

// Where focus was before a panel that closed underneath another one.
let leftUnderneath: HTMLElement | null = null;

/**
 * Gives focus back as a panel closes. Call it before the panel is unregistered. A panel that closes underneath another
 * (Back closes the one underneath first) leaves focus in the one on top. When that one closes, focus goes to what opened
 * it or, where that went with the panel underneath, to what opened the panel underneath.
 */
export function giveFocusBack(panel: HTMLElement | null, opener: HTMLElement | null): void {
  // Safari puts focus on no button that is clicked, so the page itself is what it finds there.
  const here = opener?.isConnected && opener !== document.body ? opener : leftUnderneath;
  if (panel && !isTopDialog(panel)) {
    leftUnderneath = here;
    return;
  }
  leftUnderneath = null;
  if (here?.isConnected) here.focus();
}

// How many open panels hold the page still, and how the page was before the first of them.
let pageHolds = 0;
let pageBefore = { overflow: '', paddingRight: '' };

/**
 * Stops the page behind a panel from scrolling, until the returned function is called. Panels can open over each other
 * and close in any order (Back closes the one underneath first), so the page is let go when the last one closes, as it
 * was before the first opened. `room` is the page's right padding while its scroll bar is gone, where the bar takes room.
 */
export function holdPageStill(room: string | null = null): () => void {
  const { style } = document.body;
  if (pageHolds === 0) pageBefore = { overflow: style.overflow, paddingRight: style.paddingRight };
  pageHolds += 1;
  if (room) style.paddingRight = room;
  style.overflow = 'hidden';
  let holding = true;
  return () => {
    if (!holding) return;
    holding = false;
    pageHolds -= 1;
    if (pageHolds > 0) return;
    style.overflow = pageBefore.overflow;
    style.paddingRight = pageBefore.paddingRight;
  };
}

function isTabbable(el: HTMLElement): boolean {
  // tabindex="-1" takes a control out of the Tab order on purpose (a click-away backdrop, say).
  if (el.tabIndex < 0) return false;
  if (el.getAttribute('aria-hidden') === 'true' || el.closest('[aria-hidden="true"]') !== null) return false;
  // display:none / detached elements silently no-op on .focus() AFTER we preventDefault,
  // eating the keystroke - filter them out. checkVisibility where available, else offsetParent.
  return typeof el.checkVisibility === 'function' ? el.checkVisibility() : el.offsetParent !== null;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function focusableWithin(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isTabbable);
}

/** Handle one keydown: contains Tab focus inside container. No-op for other keys. */
export function containFocus(container: HTMLElement | null, event: KeyboardEvent): void {
  if (event.key !== 'Tab' || !container || !isTopDialog(container)) return;
  const nodes = focusableWithin(container);
  if (nodes.length === 0) {
    event.preventDefault();
    return;
  }

  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const active = document.activeElement;
  const activeInside = active instanceof HTMLElement && container.contains(active);

  if (event.shiftKey) {
    if (!activeInside || active === first) {
      event.preventDefault();
      last.focus();
    }
  } else if (!activeInside || active === last) {
    event.preventDefault();
    first.focus();
  }
}
