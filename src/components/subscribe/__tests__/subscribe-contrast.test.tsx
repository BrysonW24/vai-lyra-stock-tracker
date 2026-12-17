// @vitest-environment jsdom
/**
 * /subscribe (row 512, V5-058): "(optional)", the Themes and Desks labels and the note under the
 * button were #9AA6B6 on the page's off-white, 2.4 to 1. Rewritten for the kit page: the page no
 * longer has a palette of its own. Every piece of text, every placeholder and every fill on every
 * screen takes the app's theme tokens, whose contrast the kit checks, so no page literal can fall
 * under 4.5 to 1 again. Small text stays at the 12px floor.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';

afterEach(cleanup);

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
/** A colour written into the page itself rather than taken from the theme. */
const LITERAL = /^(?:[a-z-]+:)*(?:text|bg|border|placeholder|from|via|to)-(?:\[#|white|black|gray-|slate-)/;

/** Every screen of the form, in the order a reader meets them. */
function everyScreen(): HTMLElement[] {
  const seen: HTMLElement[] = [];
  const { container } = render(<SubscribeForm telegram email live={false} />);
  const snap = () => seen.push(container.cloneNode(true) as HTMLElement);
  snap();
  fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
  snap();
  fireEvent.click(screen.getByRole('button', { name: 'Choose topics and delivery' }));
  snap();
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
  fireEvent.click(screen.getByRole('button', { name: /more$/ }));
  snap();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Email' }));
  snap();
  return seen;
}

describe('/subscribe helper text', () => {
  it('draws the helper lines, the group labels and the note in theme tokens, never a colour of its own', () => {
    const screens = everyScreen();
    const text = screens.map((el) => el.textContent).join(' ').replace(/\u00a0/g, ' ');
    expect(text).toContain('Optional. News on these comes first.');
    expect(text).toContain('Themes');
    expect(screens.at(-1)?.querySelector('#subscribe-note')?.textContent?.length).toBeGreaterThan(20);
    // The page's own classes, read from its files: the kit's pieces are checked in the kit.
    const own = ['src/app/subscribe/page.tsx', 'src/components/subscribe/SubscribeForm.tsx'].flatMap((file) =>
      readFileSync(resolve(process.cwd(), file), 'utf8')
        .split(/[\s"'`{}]+/)
        .filter((cls) => LITERAL.test(cls)),
    );
    expect(own).toEqual([]);
    // The check is not empty: the colour that failed would be caught.
    expect(LITERAL.test('text-[#9AA6B6]')).toBe(true);
  });

  it('draws every placeholder with the kit field, not a colour of its own', () => {
    const fields = everyScreen().flatMap((el) => [...el.querySelectorAll('input[placeholder], textarea[placeholder]')]);
    expect(fields.length).toBeGreaterThan(0);
    for (const field of fields) {
      expect(classesOf(field).filter((cls) => cls.startsWith('placeholder:text-['))).toEqual([]);
      expect(classesOf(field)).toContain('bg-panel');
    }
  });

  it('has no text under 12px on a phone', () => {
    const small = everyScreen().flatMap((el) =>
      [...el.querySelectorAll('*')].filter((node) => classesOf(node).some((cls) => /^text-\[(\d+(?:\.\d+)?)px\]$/.test(cls) && Number(cls.slice(6, -3)) < 12)),
    );
    expect(small.map((el) => el.textContent)).toEqual([]);
  });
});
