// @vitest-environment jsdom
/**
 * Row 619 (dark walk V9-D002): /subscribe stayed one light panel on a device set to dark. In dark
 * every light colour literal on the page and its form now takes a theme token; in light none of the
 * overrides applies, so the page is as written.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, prefetch: () => {} }),
  usePathname: () => '/subscribe',
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-theme');
  document.head.innerHTML = '';
});

// The light literals the page and form are written in. Anything matching must be re-coloured in dark.
const LIGHT = /^(?:bg-\[#F7F6F2\]|text-\[#0E1E3A\]|text-\[#5A6B82\]|placeholder:text-\[#5A6B82\]|text-\[#1E63FF\]|text-\[#8a5a10\]|bg-white\/\d+|border-white\/\d+|border-\[#0E1E3A\]\/\d+|via-white)$/;

const PROP: Record<string, string> = { bg: 'background', text: 'color', placeholder: 'color', border: 'border-color', via: 'opacity' };

async function renderSubscribe(params: Record<string, string> = {}) {
  const page = await import('@/app/subscribe/page');
  const container = render(<>{await page.default({ searchParams: Promise.resolve(params) })}</>).container;
  const sheet = document.createElement('style');
  sheet.textContent = container.querySelector('main.subscribe-page > style')?.textContent ?? '';
  document.head.appendChild(sheet);
  const rules = Array.from((sheet.sheet as CSSStyleSheet).cssRules).filter((r): r is CSSStyleRule => r instanceof CSSStyleRule);
  return { container, rules };
}

/** Rules whose selector (pseudo-element aside) matches this element right now. */
function matching(rules: CSSStyleRule[], el: Element): CSSStyleRule[] {
  return rules.filter((rule) =>
    rule.selectorText.split(',').some((sel) => {
      try {
        return el.matches(sel.replace('::placeholder', '').trim());
      } catch {
        return false;
      }
    }),
  );
}

function lightUses(container: HTMLElement): { el: Element; cls: string }[] {
  return Array.from(container.querySelectorAll('*')).flatMap((el) =>
    Array.from(el.classList)
      .filter((cls) => LIGHT.test(cls))
      .map((cls) => ({ el, cls })),
  );
}

describe('/subscribe follows the theme (row 619)', () => {
  it('ships its own dark overrides on the page', async () => {
    const { container, rules } = await renderSubscribe();
    expect(container.querySelector('main.subscribe-page')).not.toBeNull();
    expect(rules.length).toBeGreaterThan(5);
  });

  it('in dark, every light colour on the page, form and error banner takes a theme token', async () => {
    const states: Record<string, string>[] = [{}, { confirmed: '0' }, { confirmed: '1' }];
    for (const params of states) {
      const { container, rules } = await renderSubscribe(params);
      const uses = lightUses(container);
      expect(uses.length).toBeGreaterThan(10);
      const missed = uses.filter(({ el, cls }) => {
        const prop = PROP[cls.split(/[-:]/)[0]];
        return !matching(rules, el).some((rule) => {
          const value = prop === 'background' ? rule.style.getPropertyValue('background') + rule.style.getPropertyValue('background-color') : rule.style.getPropertyValue(prop);
          return prop === 'opacity' ? value !== '' : value.includes('var(--lyra-');
        });
      });
      expect(missed.map(({ el, cls }) => `${el.tagName} ${cls}`)).toEqual([]);
      cleanup();
      document.head.innerHTML = '';
    }
  });

  it('lifts brand-blue and warning text to tokens that read on the dark ground', async () => {
    const { container, rules } = await renderSubscribe({ confirmed: '0' });
    const blue = container.querySelector('.text-\\[\\#1E63FF\\]')!;
    const warn = container.querySelector('.text-\\[\\#8a5a10\\]')!;
    expect(matching(rules, blue).map((r) => r.style.getPropertyValue('color')).join()).toContain('--lyra-blue-info-rgb');
    expect(matching(rules, warn).map((r) => r.style.getPropertyValue('color')).join()).toContain('--lyra-accent-rgb');
  });

  it('in light, none of the overrides applies', async () => {
    const { container, rules } = await renderSubscribe({ confirmed: '0' });
    document.documentElement.setAttribute('data-theme', 'light');
    const hit = lightUses(container).filter(({ el }) => matching(rules, el).length > 0);
    expect(hit.map(({ el, cls }) => `${el.tagName} ${cls}`)).toEqual([]);
  });
});
