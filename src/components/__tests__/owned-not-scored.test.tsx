// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { OwnedNotScored, ownedLine } from '@/components/OwnedNotScored';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a name the reader holds but Lyra does not score (row 457)', () => {
  it('sums the lots of the symbol and ignores others', () => {
    const lots = [
      { symbol: 'BHP', quantity: 10, averageBuyPrice: 40 },
      { symbol: 'bhp', quantity: 10, averageBuyPrice: 50 },
      { symbol: 'CBA.AX', quantity: 5, averageBuyPrice: 100 },
    ];
    expect(ownedLine('BHP', lots)).toEqual({ quantity: 20, averagePrice: 45 });
    expect(ownedLine('ZZZ', lots)).toBeNull();
  });

  it('says the reader holds it, shows the live price and the gain, and says it is not scored', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ valid: true, price: 55, currency: 'USD' }))));
    render(<OwnedNotScored symbol="BHP" accountLots={[{ quantity: 10, averagePrice: 40 }]} />);
    await waitFor(() => expect(screen.getByTestId('owned-not-scored').textContent).toContain('+37.5% on your cost'));
    const text = screen.getByTestId('owned-not-scored').textContent ?? '';
    expect(text).toContain('You hold this');
    // No date came with the price, so it is never called the price now.
    expect(text).toContain('At its last close US$55.00');
    expect(text).not.toContain('Now');
    expect(text).toContain('does not score BHP');
  });

  it('shows nothing for a name the reader does not hold', () => {
    const { container } = render(<OwnedNotScored symbol="ZZZ" accountLots={[]} />);
    expect(container.textContent).toBe('');
  });
});
