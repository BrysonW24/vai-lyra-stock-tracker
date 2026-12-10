// @vitest-environment jsdom
/**
 * /subscribe on a phone (row 582): the topic chips were 31px tall and the brand link home 34px,
 * under the 44px touch floor, and "Themes" was cut at 320 and 375 because its label sat in a
 * fixed 64px column beside the chips. The chips and the link are 44px tall below md, and on a
 * phone each group label takes its own row above its chips. tests/e2e/subscribe-fit.e2e.ts
 * measures the same in a browser.
 */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';

afterEach(cleanup);

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

describe('/subscribe on a phone', () => {
  it('draws every topic chip at least 44px tall below md', () => {
    render(<SubscribeForm telegram email />);
    const chips = screen.getByRole('group', { name: 'Topics' }).querySelectorAll('button');
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) expect(classesOf(chip), chip.textContent ?? '').toContain('max-md:min-h-11');
  });

  it('gives the Themes and Desks labels a row of their own, not a narrow column', () => {
    render(<SubscribeForm telegram email />);
    for (const word of ['Themes', 'Desks']) {
      const label = screen.getByText(word, { exact: true });
      expect(classesOf(label)).toEqual(expect.arrayContaining(['max-md:basis-full', 'max-md:w-auto']));
      expect(classesOf(label).filter((cls) => /^max-md:w-\d/.test(cls))).toEqual([]);
      expect(classesOf(label.parentElement as Element)).toContain('flex-wrap');
    }
  });

  it('makes the brand link home 44px tall and the footer line 12px', async () => {
    const page = (await import('@/app/subscribe/page')) as unknown as { default: (props: object) => ReactNode | Promise<ReactNode> };
    const { container } = render(<>{await page.default({ searchParams: Promise.resolve({}) })}</>);
    const home = container.querySelector('header a[href="/welcome"]') as Element;
    expect(classesOf(home)).toContain('max-md:min-h-11');
    const footer = screen.getByText(/Research only - not financial advice/);
    expect(classesOf(footer)).toContain('max-md:text-xs');
  });
});
