/**
 * What "works on a phone" means for Lyra, measured in the page. Shared by walk-mobile.mjs and any
 * browser test, so the report and the guard can never disagree.
 *
 * `measureMobile` is serialised into the browser by page.evaluate: it must stay self-contained.
 */
export const TEXT_FLOOR_PX = 12;
export const TAP_FLOOR_PX = 44;
/** The control as drawn, whatever its hit area (walk harness check 21). */
export const CONTROL_FLOOR_PX = 28;
/** Running copy: a paragraph or list item long enough to be read rather than glanced at. */
export const BODY_FLOOR_PX = 14;

export function measureMobile({ textFloor, tapFloor, controlFloor, bodyFloor, selector = 'body', includeInlineLinks = false }) {
  const doc = document.documentElement;
  const scope = document.querySelector(selector);
  if (!scope) throw new Error(`Measurement scope not found: ${selector}`);
  const clean = (t) => (t ?? '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    if (el.closest('details:not([open])') && !el.closest('summary')) return false;
    if (el.closest('[aria-hidden="true"], .sr-only')) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return false;
    // Off-canvas drawers are not on screen.
    if (r.right <= 0 || r.left >= doc.clientWidth + 400) return false;
    for (let n = el; n && n !== doc; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
    }
    return true;
  };
  const describe = (el) =>
    `${el.tagName.toLowerCase()} "${clean(el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder')).slice(0, 44)}"`;

  const small = [];
  for (const el of scope.querySelectorAll('*')) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION'].includes(el.tagName)) continue;
    const own = clean([...el.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join(' '));
    if (!own || !visible(el)) continue;
    let size = parseFloat(getComputedStyle(el).fontSize);
    // SVG text scales with its viewBox: measure what actually paints.
    const svg = el.ownerSVGElement;
    if (svg && svg.viewBox?.baseVal?.width) size *= svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    if (size < textFloor - 0.05) small.push(`${size.toFixed(1)}px ${own.slice(0, 36)}`);
  }

  const smallBody = [];
  for (const el of scope.querySelectorAll('p, li')) {
    const text = clean(el.textContent);
    if (text.length < 80 || el.querySelector('p, li, div') || !visible(el) || el.closest('footer')) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < bodyFloor - 0.05) smallBody.push(`${size.toFixed(1)}px ${text.slice(0, 36)}`);
  }

  const tiny = [];
  const short = [];
  let targetCount = 0;
  const controls = scope.querySelectorAll(
    'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=switch], [role=checkbox], [role=radio], [role=link]',
  );
  for (const el of controls) {
    if (!visible(el) || el.matches(':disabled, [aria-disabled=true]')) continue;
    // WCAG 2.5.8: a link inside a sentence is exempt.
    if (!includeInlineLinks && el.tagName === 'A' && getComputedStyle(el).display === 'inline') {
      const para = el.closest('p, li, td');
      if (para && clean(para.textContent).length > clean(el.textContent).length + 12) continue;
    }
    targetCount += 1;
    const textLink = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
    const tick = el.type === 'checkbox' || el.type === 'radio';
    const drawn = (el.tagName === 'INPUT' && el.closest('label')) || el;
    const rect = drawn.getBoundingClientRect();
    if (!textLink && !tick && rect.height < controlFloor - 0.5) short.push(`${Math.round(rect.height)}px ${describe(el)}`);
    // Measure each target independently. A label linked by for/id activates the input too.
    const labels = tick && el.labels ? [...el.labels].filter(visible) : [];
    const sizes = [el, ...labels].flatMap((target) => {
      const style = getComputedStyle(target);
      const after = getComputedStyle(target, '::after');
      const sizes = [];
      if (style.pointerEvents !== 'none') {
        const { width: w, height: h } = target.getBoundingClientRect();
        sizes.push({ w, h });
      }
      // The app also uses transparent pseudo-elements as touch targets.
      if (!['none', 'normal'].includes(after.content) && after.position === 'absolute' && after.pointerEvents !== 'none') {
        sizes.push({ w: parseFloat(after.width) || 0, h: parseFloat(after.height) || 0 });
      }
      return sizes;
    });
    if (sizes.every(({ w, h }) => w < tapFloor - 0.5 || h < tapFloor - 0.5)) {
      tiny.push(`${sizes.map(({ w, h }) => `${Math.round(w)}x${Math.round(h)}`).join(' or ') || 'no hit area'} ${describe(el)}`);
    }
  }

  const overflow = doc.scrollWidth - doc.clientWidth;
  const wide = [];
  if (overflow > 0) {
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.right > doc.clientWidth + 1 && visible(el)) wide.push(`${describe(el)} +${Math.round(r.right - doc.clientWidth)}`);
      if (wide.length >= 6) break;
    }
  }

  // First meaningful content: the first real block of the page body (rows, a form, a card, a chart),
  // not the header, the headline or a banner. It should start above the bottom bar on first paint.
  const main = document.querySelector('main') ?? document.body;
  const bottomBar = [...document.querySelectorAll('nav')].find((n) => {
    const s = getComputedStyle(n);
    return s.position === 'fixed' && n.getBoundingClientRect().bottom >= window.innerHeight - 2 && visible(n);
  });
  const fold = bottomBar ? bottomBar.getBoundingClientRect().top : window.innerHeight;
  const blocks = [...main.querySelectorAll('table, form, ul, ol, svg[viewBox], input, [class*="terminal-panel"], article')]
    .filter((el) => visible(el) && el.getBoundingClientRect().height >= 40 && !el.closest('header, nav, [data-banner]'));
  const contentTop = blocks.length ? Math.round(Math.min(...blocks.map((el) => el.getBoundingClientRect().top))) : null;

  return {
    overflow,
    wide,
    smallCount: small.length,
    small: [...new Set(small)].slice(0, 15),
    targetCount,
    tapCount: tiny.length,
    tap: [...new Set(tiny)].slice(0, 25),
    shortCount: short.length,
    short: [...new Set(short)].slice(0, 25),
    bodyCount: smallBody.length,
    body: [...new Set(smallBody)].slice(0, 10),
    contentTop,
    aboveFold: contentTop === null ? null : contentTop < fold - 48,
  };
}
