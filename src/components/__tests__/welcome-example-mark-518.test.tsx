// @vitest-environment jsdom
/**
 * Row 518, D2: the /welcome chart panel marks its authored figures with the shared Example mark, the
 * same shape and place as every other example on Lyra, instead of a separate "ILLUSTRATIVE" chip.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ArtisticTradingView } from '@/components/ArtisticTradingView';

afterEach(cleanup);

it('the welcome chart panel carries one shared Example mark and no separate Illustrative chip', () => {
  const { container } = render(<ArtisticTradingView />);
  const marks = container.querySelectorAll('[data-mark]');
  expect(marks).toHaveLength(1);
  expect(marks[0].getAttribute('data-mark')).toBe('example');
  expect(marks[0].textContent).toBe('Example');
  expect(container.textContent).not.toMatch(/illustrative/i);
});
