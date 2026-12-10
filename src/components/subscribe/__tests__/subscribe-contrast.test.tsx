// @vitest-environment jsdom
/**
 * /subscribe (row 512, V5-058): "(optional)", the Themes and Desks labels and the note under the
 * button were #9AA6B6 on the page's off-white, 2.4 to 1. This reads the colour every piece of text
 * on the form is drawn in and checks it against the page behind it.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';

afterEach(cleanup);

/** The page behind the form (src/app/subscribe/page.tsx); the form's own cards are white over it, which is lighter. */
const PAGE = '#F7F6F2';
const channel = (hex: string, at: number) => {
  const value = parseInt(hex.slice(at, at + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};
const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
/** The hex colour an element's text is drawn in, from the nearest `text-[#...]` class; null on a filled chip. */
function inkOf(el: Element): string | null {
  for (let at: Element | null = el; at; at = at.parentElement) {
    const classes = classesOf(at);
    if (classes.includes('text-white')) return null;
    const ink = classes.map((cls) => cls.match(/^text-\[(#[0-9A-Fa-f]{6})\]$/)).find(Boolean);
    if (ink) return ink[1];
  }
  return null;
}
/** Every piece of text on the form under 4.5 to 1 against the page, as "words (colour, ratio)". */
function faintText(root: Element): string[] {
  const faint: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    const words = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent?.trim() ?? '').join(' ').trim();
    const ink = words ? inkOf(el) : null;
    if (ink && contrast(ink, PAGE) < 4.5) faint.push(`${words.slice(0, 40)} (${ink}, ${contrast(ink, PAGE).toFixed(2)})`);
  }
  return faint;
}

describe('/subscribe helper text', () => {
  it('draws "(optional)", the group labels and the note at 4.5 to 1 or better', () => {
    const { container } = render(<SubscribeForm telegram email />);
    expect(screen.getByText('(optional)')).toBeTruthy();
    expect(screen.getByText('Themes')).toBeTruthy();
    expect(container.querySelector('#subscribe-note')?.textContent?.length).toBeGreaterThan(20);
    expect(faintText(container)).toEqual([]);
    // The old colour would fail this check, so the check is not empty.
    expect(contrast('#9AA6B6', PAGE)).toBeLessThan(3);
  });

  it('draws every placeholder at 4.5 to 1 or better, on the page and on the white box', () => {
    const { container } = render(<SubscribeForm telegram email />);
    const fields = [...container.querySelectorAll('input[placeholder], textarea[placeholder]')];
    expect(fields.length).toBeGreaterThan(0);
    const faint = fields.flatMap((field) => {
      const ink = classesOf(field).map((cls) => cls.match(/^placeholder:text-\[(#[0-9A-Fa-f]{6})\]$/)).find(Boolean)?.[1];
      // The page's own palette sets its placeholder colour; the global rule does not reach it.
      if (!ink) return [`${field.getAttribute('placeholder')} (no placeholder colour)`];
      return [PAGE, '#FFFFFF']
        .filter((behind) => contrast(ink, behind) < 4.5)
        .map((behind) => `${field.getAttribute('placeholder')} (${ink} on ${behind}, ${contrast(ink, behind).toFixed(2)})`);
    });
    expect(faint).toEqual([]);
  });

  it('has no text under 12px on a phone', () => {
    const { container } = render(<SubscribeForm telegram email />);
    const small = [...container.querySelectorAll('*')].filter((el) => {
      const classes = classesOf(el);
      return classes.some((cls) => /^text-\[(\d+(?:\.\d+)?)px\]$/.test(cls) && Number(cls.slice(6, -3)) < 12) && !classes.includes('max-md:text-xs');
    });
    expect(small.map((el) => el.textContent)).toEqual([]);
  });
});
