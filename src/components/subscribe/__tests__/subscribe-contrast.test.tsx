// @vitest-environment jsdom
/**
 * /subscribe (row 512, V5-058): "(optional)", the Themes and Desks labels and the note under the
 * button were #9AA6B6 on the page's off-white, 2.4 to 1. Rewritten for the kit page: the page no
 * longer has a palette of its own. Every piece of text, every placeholder and every fill on every
 * screen takes the app's theme tokens, whose contrast the kit checks, so no page literal can fall
 * under 4.5 to 1 again. Small text stays at the 12px floor.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';

afterEach(cleanup);

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
/**
 * A colour of the page's own rather than a theme token: a hex value, a grey scale, or white or black
 * at part strength, as the old cream palette was written. The kit's white tick on its blue fill is a
 * token pairing, not one of these.
 */
const LITERAL = /^(?:[a-z-]+:)*(?:text|bg|border|placeholder|from|via|to)-(?:\[#[0-9a-f]{3,8}\]|(?:gray|slate|zinc|neutral|stone)-\d+|(?:white|black)\/\d+)/i;
const literals = (root: Element) => [...root.querySelectorAll('*')].flatMap((node) => classesOf(node).filter((cls) => LITERAL.test(cls)));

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
  cleanup();
  const launch = render(<SubscribeForm telegram email live={false} />).container;
  fireEvent.click(screen.getByRole('button', { name: 'Tell me when it starts' }));
  seen.push(launch.cloneNode(true) as HTMLElement);
  return seen;
}

/** The page itself, on the sign-up and on each result a link from an email lands on. */
async function everyPage(): Promise<HTMLElement[]> {
  const page = (await import('@/app/subscribe/page')) as unknown as { default: (props: object) => ReactNode | Promise<ReactNode> };
  const seen: HTMLElement[] = [];
  for (const params of [{}, { confirmed: '1' }, { confirmed: '0' }, { unsubscribed: '1' }, { unsubscribed: '0' }]) {
    seen.push(render(<>{await page.default({ searchParams: Promise.resolve(params) })}</>).container.cloneNode(true) as HTMLElement);
    cleanup();
  }
  return seen;
}

describe('/subscribe helper text', () => {
  it('draws the helper lines, the group labels and the note in theme tokens, never a colour of its own', async () => {
    const screens = everyScreen();
    const text = screens.map((el) => el.textContent).join(' ').replace(/\u00a0/g, ' ');
    expect(text).toContain('Optional. News on these comes first.');
    expect(text).toContain('Themes');
    expect(screens.at(-1)?.querySelector('#subscribe-note')?.textContent?.length).toBeGreaterThan(20);
    // What is drawn, on every screen of the form and every state of the page.
    expect([...screens, ...(await everyPage())].flatMap(literals)).toEqual([]);
    // The check is not empty: the grey that failed, and the old page's ground, would be caught.
    const old = document.createElement('p');
    old.className = 'text-[#9AA6B6] bg-white/70';
    expect(literals(document.createElement('div').appendChild(old).parentElement!)).toEqual(['text-[#9AA6B6]', 'bg-white/70']);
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
