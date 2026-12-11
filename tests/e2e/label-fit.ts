import type { Page } from '@playwright/test';
import { asReturningVisitor, expect } from './support';

/**
 * Measured in the page, inside <main>: a label wider than its box (cut with an ellipsis, clamped,
 * or spilling out of it), and a button or link drawn under 44px high. CI runs this on Linux fonts,
 * which are wider than a phone's, so a label that only just fits on a phone fails here. Serialised into the browser
 * by page.evaluate, so it must stay self-contained.
 */
export function measureFit(tapFloor: number) {
  const main = document.querySelector('main') ?? document.body;
  const clean = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
  const visible = (el: Element) => {
    if (el.closest('details:not([open])') && !el.closest('summary')) return false;
    if (el.closest('[aria-hidden="true"], .sr-only')) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return false;
    for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
    }
    return true;
  };

  const cut: string[] = [];
  for (const el of main.querySelectorAll<HTMLElement>('*')) {
    if (el instanceof SVGElement || el.closest('svg')) continue;
    const own = clean([...el.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join(' '));
    const style = getComputedStyle(el);
    const ellipsis = style.textOverflow === 'ellipsis';
    const clamped = style.getPropertyValue('-webkit-line-clamp') !== 'none' && style.getPropertyValue('-webkit-line-clamp') !== '';
    if ((!own && !ellipsis && !clamped) || !clean(el.textContent) || !visible(el)) continue;
    // An inline box has no width of its own to be wider than.
    if (el.clientWidth === 0) continue;
    const said = clean(el.textContent).slice(0, 40);
    if (ellipsis || clamped || style.overflowX !== 'visible') {
      // The box hides what does not fit: scrollWidth is the width the text wanted.
      if (el.scrollWidth > el.clientWidth + 1) cut.push(`${el.scrollWidth}px in ${el.clientWidth}px "${said}"`);
      else if (clamped && el.scrollHeight > el.clientHeight + 1) cut.push(`clamped "${said}"`);
      continue;
    }
    // Nothing is hidden, so text that does not fit spills out of the box. Measure the text itself:
    // on touch a button or link narrower than 44px carries a wider transparent hit area
    // (globals.css, pointer: coarse), and scrollWidth would count that area as overflow.
    const range = document.createRange();
    range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    if (text.right > box.right + 1 || text.left < box.left - 1) cut.push(`${Math.round(text.width)}px in ${Math.round(box.width)}px "${said}"`);
  }

  const short: string[] = [];
  for (const el of main.querySelectorAll<HTMLElement>('button, a[href], summary, [role=button], [role=tab]')) {
    if (!visible(el)) continue;
    // The demo banner at the top of <main> belongs to the app shell, not to the page under test.
    if (el.getAttribute('href')?.startsWith('/auth/')) continue;
    // WCAG 2.5.8: a link inside a sentence is exempt.
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') {
      const para = el.closest('p, li, td');
      if (para && clean(para.textContent).length > clean(el.textContent).length + 12) continue;
    }
    const r = el.getBoundingClientRect();
    if (r.height < tapFloor - 0.5) short.push(`${Math.round(r.width)}x${Math.round(r.height)} ${el.tagName.toLowerCase()} "${clean(el.getAttribute('aria-label') || el.textContent).slice(0, 40)}"`);
  }

  return { cut: [...new Set(cut)].slice(0, 25), short: [...new Set(short)].slice(0, 25) };
}

/** Open a page at one phone width and expect every label to fit its box and every target to be 44px high. */
export async function expectLabelsAndTargetsFit(page: Page, route: string, width: number) {
  await page.setViewportSize({ width, height: 812 });
  await asReturningVisitor(page);
  await page.goto(route);
  await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
  await expect(page.locator('main')).toBeVisible();
  const found = await page.evaluate(measureFit, 44);
  expect.soft(found.cut, `labels wider than their box at ${width}px on ${route}`).toEqual([]);
  expect.soft(found.short, `buttons and links under 44px high at ${width}px on ${route}`).toEqual([]);
}

/** Open a page at any width and expect every label to fit its box: wrapped or given room, never cut. */
export async function expectLabelsFit(page: Page, route: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await asReturningVisitor(page);
  await page.goto(route);
  await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
  await expect(page.locator('main')).toBeVisible();
  const found = await page.evaluate(measureFit, 0);
  expect.soft(found.cut, `labels wider than their box at ${width}px on ${route}`).toEqual([]);
}
