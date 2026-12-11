// @vitest-environment jsdom
/**
 * Row 598 (walk V9-S002/S015): Solo /welcome had 41 text elements under 11px and stayed light in dark
 * mode. Every text on the rendered page is now 12px or more, and in dark each light colour it uses
 * takes a theme token.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, prefetch: () => {} }),
  usePathname: () => '/welcome',
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-theme');
  document.head.innerHTML = '';
});

async function renderWelcome() {
  const page = await import('@/app/welcome/page');
  return render(<>{await page.default()}</>).container;
}

const px = (v: string) => Number.parseFloat(v);

describe('Solo /welcome (row 598)', () => {
  it('has no text under 12px: no small size class, no small inline or stylesheet font size', async () => {
    const container = await renderWelcome();
    const small: string[] = [];
    for (const el of Array.from(container.querySelectorAll<HTMLElement>('*'))) {
      for (const cls of Array.from(el.classList)) {
        const m = /^text-\[(\d+(?:\.\d+)?)px\]$/.exec(cls);
        if (m && px(m[1]) < 12) small.push(`${el.tagName} ${cls}`);
      }
      if (el.style.fontSize && px(el.style.fontSize) < 12) small.push(`${el.tagName} style ${el.style.fontSize}`);
      const attr = el.getAttribute('font-size');
      if (attr && px(attr) < 12) small.push(`${el.tagName} font-size=${attr}`);
    }
    for (const style of Array.from(container.querySelectorAll('style'))) {
      for (const m of (style.textContent ?? '').matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) if (px(m[1]) < 12) small.push(`style ${m[0]}`);
    }
    expect(small).toEqual([]);
  });

  it('in dark, the page and its light text and panels take theme tokens; in light they stay as written', async () => {
    const container = await renderWelcome();
    // The page ships its own dark overrides; move that <style> into <head> so the CSSOM parses it.
    const sheet = document.createElement('style');
    sheet.textContent = container.querySelector('main.welcome-page > style')?.textContent ?? '';
    document.head.appendChild(sheet);
    const rules = Array.from((sheet.sheet as CSSStyleSheet).cssRules).filter((r): r is CSSStyleRule => r instanceof CSSStyleRule);
    // A rule that matches this element right now and sets the property from a theme token.
    const tokenised = (el: Element, prop: string) =>
      rules.some((r) => {
        try {
          return el.matches(r.selectorText) && r.style.getPropertyValue(prop).includes('var(--lyra-');
        } catch {
          return false;
        }
      });
    const all = Array.from(container.querySelectorAll<HTMLElement>('*'));
    const main = container.querySelector('main.welcome-page') as HTMLElement;
    const checks: Array<[string, string]> = [
      ['text-[#0E1E3A]', 'color'],
      ['text-[#5A6B82]', 'color'],
      ['bg-white/70', 'background-color'],
      ['border-white/80', 'border-color'],
    ];
    expect(tokenised(main, 'background')).toBe(true);
    for (const [cls, prop] of checks) {
      const el = all.find((e) => e !== main && e.classList.contains(cls));
      expect(el, cls).toBeTruthy();
      expect(tokenised(el!, prop), cls).toBe(true);
    }
    document.documentElement.setAttribute('data-theme', 'light');
    expect(tokenised(main, 'background')).toBe(false);
    expect(tokenised(all.find((e) => e.classList.contains('text-[#0E1E3A]'))!, 'color')).toBe(false);
  });
});
