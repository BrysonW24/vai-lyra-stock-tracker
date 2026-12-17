// @vitest-environment jsdom
/**
 * The ticker page while it loads, as ticker.html draws it: the cards hold their sizes with grey bars, so nothing
 * jumps when the figures arrive (Lyra-check-b, GAPS.md, 17 Dec).
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import TickerLoading from '@/app/tickers/[symbol]/loading';

afterEach(cleanup);

describe('the ticker loading frame', () => {
  it('draws who, the price, the two buttons, the score and "What moves the score" in the page order, as grey bars', () => {
    const { container } = render(<TickerLoading />);
    const order = ['who', 'price', 'actions', 'score', 'drivers'].map((part) => container.querySelector(`[data-testid="loading-${part}"]`));
    expect(order.every(Boolean)).toBe(true);
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // The bars are pictures of what is coming, hidden from a screen reader; no figure is made up.
    expect(container.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(10);
    order.forEach((part) => expect(part!.getAttribute('aria-hidden')).toBe('true'));
    expect(container.textContent).not.toMatch(/\d/);
  });

  it('says "Loading the page" once, as a status, and keeps the busy page marked', () => {
    render(<TickerLoading />);
    expect(screen.getAllByRole('status').map((s) => s.textContent)).toContain('Loading the page');
    expect(screen.getByRole('main').getAttribute('aria-busy')).toBe('true');
  });
});
