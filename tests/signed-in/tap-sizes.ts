/**
 * Everything a person can press on the screen as it stands, smaller than the floor either way, as lines of
 * "<width> x <height>  <tag>  <what it says>". The floor is 44px, a finger's; a caller reading the screen with a
 * mouse passes its own. A link inside a sentence is listed too, and is a person's to judge.
 *
 * Runs inside the page, so it stands alone: nothing outside this function is in reach there.
 *
 * Measured the way a press meets it:
 *  - a control that sits inside its own label is measured by that label, since a press anywhere on the label lands
 *    in the control: a radio tucked out of sight under a drawn one, or a search field inside its box;
 *  - a see-through control with no label is measured by its own box, since it is the very thing pressed: a slider
 *    laid over a drawn track;
 *  - anything clipped out of sight or shrunk to a pixel with no label, such as a "Skip to content" link that only a
 *    keyboard can bring up, is left out;
 *  - a size is given to one decimal, so 43.2 does not read as 44.
 */
export function smallTargets(floor?: number): string[] {
  const FLOOR = floor ?? 44;
  const found: string[] = [];
  const seen = new Set<Element>();
  const outOfSight = (element: Element): boolean => {
    const box = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    if (box.width <= 1 && box.height <= 1) return true;
    return style.position === 'absolute' && /rect\(\s*0(px)?[\s,]+0(px)?[\s,]+0(px)?[\s,]+0(px)?\s*\)/.test(style.clip);
  };
  /** The label that takes a press for this control, if it has one. */
  const labelOf = (element: Element): HTMLElement | null => {
    if (!(element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement)) return null;
    return element.labels?.[0] ?? element.closest('label');
  };
  const tappable = 'a[href], button, input, select, textarea, summary, [role="button"], [role="switch"], [role="tab"], [role="link"], [role="checkbox"], [role="radio"]';
  for (const element of document.querySelectorAll<HTMLElement>(tappable)) {
    const style = window.getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none' || element.closest('[inert], [aria-hidden="true"]')) continue;
    if (element instanceof HTMLInputElement && element.type === 'hidden') continue;
    let target: HTMLElement = element;
    const label = labelOf(element);
    if (outOfSight(element)) {
      if (!label) continue;
      target = label;
    } else if (label && (label.contains(element) || style.opacity === '0')) {
      // A see-through input is the usual way to keep a real checkbox under a drawn one: its label is what shows.
      target = label;
    }
    if (seen.has(target)) continue;
    seen.add(target);
    const box = target.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    if (box.width >= FLOOR && box.height >= FLOOR) continue;
    const says = (element.getAttribute('aria-label') || target.innerText || target.textContent || label?.textContent || element.getAttribute('title') || element.tagName).trim().replace(/\s+/g, ' ').slice(0, 60);
    const size = (value: number) => String(Math.round(value * 10) / 10);
    found.push(`${size(box.width)} x ${size(box.height)}  ${target.tagName.toLowerCase()}  ${says}`);
  }
  return found;
}
