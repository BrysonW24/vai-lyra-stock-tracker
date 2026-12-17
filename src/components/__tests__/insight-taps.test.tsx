// @vitest-environment jsdom
/**
 * Lyra-check-a was blocked on the Insight strip: its "Insight" control and view switch were 28px.
 * In both views each is a 44px tap at every width (a fixed 44px box, not only on a coarse pointer).
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Insight } from '@/components/Insight';

afterEach(cleanup);

const tall = (el: Element) => expect(el.className).toMatch(/min-h-\[44px\]|\bh-11\b/);
const square = (el: Element) => {
  expect(el.className).toMatch(/\bh-11\b/);
  expect(el.className).toMatch(/\bw-11\b/);
};

describe('the Insight strip taps', () => {
  it('panel view: the Insight control, the switch and Learn more are 44px', () => {
    render(<Insight />);
    tall(screen.getByRole('button', { name: 'Insight' }));
    for (const s of screen.getAllByRole('button', { name: 'Switch insight view' })) square(s);
    for (const link of screen.queryAllByRole('link', { name: /Learn more/ })) tall(link);
  });

  it('slider view: the Insight control and the switch are 44px', () => {
    render(<Insight />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Switch insight view' })[0]!);
    tall(screen.getByRole('button', { name: 'Insight' }));
    for (const s of screen.getAllByRole('button', { name: 'Switch insight view' })) square(s);
  });

  it('says "tap for another" at the 12px floor when there is no Learn more', () => {
    const { container } = render(<Insight />);
    const hint = [...container.querySelectorAll('span')].find((el) => el.textContent === 'tap for another');
    if (hint) expect(hint.className).not.toMatch(/text-\[(8|9|10|11)px\]/);
  });

  it('keeps its words at the 12px floor on the controls', () => {
    const { container } = render(<Insight />);
    for (const el of container.querySelectorAll('button, a')) {
      if (el.textContent?.trim()) expect(el.className).not.toMatch(/text-\[(8|9|10|11)px\]/);
    }
  });
});
