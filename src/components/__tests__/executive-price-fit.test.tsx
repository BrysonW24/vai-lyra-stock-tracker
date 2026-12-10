// @vitest-environment jsdom
/** Row 550: a price that does not fit a 320px tile at 12px drops its cents (and, from 100,000, reads in thousands). */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PriceFigure, shortPrice } from '@/components/ExecutiveStrip';

afterEach(cleanup);

describe('narrow price tile', () => {
  it('keeps a three-digit price whole', () => {
    expect(shortPrice(457.12)).toBe('$457.12');
    const { container } = render(<PriceFigure value={457.12} />);
    expect(container.textContent).toBe('$457.12');
  });

  it('a four-digit price drops its cents below 400px and keeps the full figure from 400px', () => {
    expect(shortPrice(1234.56)).toBe('$1,235');
    const { container } = render(<PriceFigure value={1234.56} />);
    expect(container.querySelector('.min-\\[400px\\]\\:hidden')?.textContent).toBe('$1,235');
    expect(container.querySelector('.hidden')?.textContent).toBe('$1,234.56');
  });

  it('a five-digit price fits as it is (about 50px); a six-digit one reads in thousands', () => {
    expect(shortPrice(12345.67)).toBe('$12,346');
    expect(shortPrice(700_000)).toBe('$700K');
  });

  it('a missing price stays a dash', () => {
    expect(shortPrice(Number.NaN)).toBe('-');
  });
});
