import { describe, expect, it } from 'vitest';
import { shouldAutoOpenProductTour } from '@/lib/product-tour';

describe('shouldAutoOpenProductTour', () => {
  it('opens once for a new visitor and never again once seen', () => {
    expect(shouldAutoOpenProductTour(false)).toBe(true);
    expect(shouldAutoOpenProductTour(true)).toBe(false);
  });
});
