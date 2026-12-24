/**
 * Everything a finger can press on the screen as it stands, smaller than 44px either way, as lines of
 * "<width> x <height>  <tag>  <what it says>". A link inside a sentence is listed too, and is a person's to judge.
 *
 * Runs inside the page, so it stands alone: nothing outside this function is in reach there.
 *
 * Measured the way a finger meets it:
 *  - a choice whose own input is tucked out of sight (a radio or checkbox inside its label) is measured by that
 *    label, which is what takes the tap;
 *  - anything else clipped out of sight, such as a "Skip to content" link that only a keyboard can bring up, is
 *    left out;
 *  - a size is given to one decimal, so 43.2 does not read as 44.
 */
export function smallTargets(): string[] {
  const FLOOR = 44;
  const found: string[] = [];
  const seen = new Set<Element>();
  const outOfSight = (element: Element): boolean => {
    const box = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    if (box.width <= 1 && box.height <= 1) return true;
    // A see-through input is the usual way to keep a real checkbox under a drawn one.
    if (element instanceof HTMLInputElement && style.opacity === '0') return true;
    return style.position === 'absolute' && /rect\(\s*0(px)?[\s,]+0(px)?[\s,]+0(px)?[\s,]+0(px)?\s*\)/.test(style.clip);
  };
  const tappable = 'a[href], button, input, select, textarea, summary, [role="button"], [role="switch"], [role="tab"], [role="link"], [role="checkbox"], [role="radio"]';
  for (const element of document.querySelectorAll<HTMLElement>(tappable)) {
    const style = window.getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none' || element.closest('[inert], [aria-hidden="true"]')) continue;
    if (element instanceof HTMLInputElement && element.type === 'hidden') continue;
    let target: HTMLElement = element;
    if (outOfSight(element)) {
      const label = element instanceof HTMLInputElement ? (element.labels?.[0] ?? element.closest('label')) : null;
      if (!label) continue;
      target = label;
    }
    if (seen.has(target)) continue;
    seen.add(target);
    const box = target.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    if (box.width >= FLOOR && box.height >= FLOOR) continue;
    const says = (element.getAttribute('aria-label') || target.innerText || target.textContent || element.getAttribute('title') || element.tagName).trim().replace(/\s+/g, ' ').slice(0, 60);
    const size = (value: number) => String(Math.round(value * 10) / 10);
    found.push(`${size(box.width)} x ${size(box.height)}  ${target.tagName.toLowerCase()}  ${says}`);
  }
  return found;
}
