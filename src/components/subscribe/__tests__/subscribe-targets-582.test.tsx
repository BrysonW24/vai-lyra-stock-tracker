// @vitest-environment jsdom
/**
 * /subscribe on a phone (row 582): the topic chips were 31px tall and the brand link home 34px,
 * under the 44px touch floor, and "Themes" was cut at 320 and 375 because its label sat in a
 * fixed 64px column beside the chips. Rewritten for the kit page (three short screens): the chips,
 * "more" and the link are 44px tall at every width, and each group label has its own row above its
 * chips, outside their wrapping row. tests/e2e/subscribe-fit.e2e.ts measures the same in a browser.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';

afterEach(cleanup);

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

/** The topics screen: Get the briefing, then Skip the holdings. */
function topicsScreen() {
  render(<SubscribeForm telegram email live />);
  fireEvent.click(screen.getByRole('button', { name: 'Get the briefing' }));
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
  return screen.getByRole('group', { name: 'Topics' });
}

describe('/subscribe on a phone', () => {
  it('draws every topic chip, and "more", at least 44px tall', () => {
    const chips = topicsScreen().querySelectorAll('button');
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) expect(classesOf(chip), chip.textContent ?? '').toContain('min-h-11');
  });

  it('gives the Themes and Desks labels a row of their own, not a narrow column', () => {
    const group = topicsScreen();
    for (const word of ['Themes', 'Desks']) {
      const label = screen.getByText(word, { exact: true });
      expect(group.contains(label)).toBe(true);
      expect(classesOf(label).filter((cls) => /^(?:max-md:)?w-\d/.test(cls))).toEqual([]);
      // Not inside the chips' wrapping row, so it never shares a line with them.
      expect(classesOf(label.parentElement as Element)).not.toContain('flex-wrap');
    }
  });

  it('makes the brand link home 44px tall and the footer line 12px', async () => {
    const page = (await import('@/app/subscribe/page')) as unknown as { default: (props: object) => ReactNode | Promise<ReactNode> };
    const { container } = render(<>{await page.default({ searchParams: Promise.resolve({}) })}</>);
    const home = container.querySelector('header a[href="/welcome"]') as Element;
    expect(classesOf(home)).toContain('min-h-11');
    const footer = screen.getByText(/Research only - not financial advice/).parentElement as Element;
    expect(classesOf(footer)).toContain('text-xs');
  });
});
