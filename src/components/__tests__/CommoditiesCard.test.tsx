// @vitest-environment jsdom
/** There is no commodity price feed, so the card must carry no price and must call its notes samples. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CommoditiesCard } from '@/components/CommoditiesCard';
import { COMMODITIES } from '@/lib/commodities';

afterEach(cleanup);

describe('CommoditiesCard', () => {
  it('lists every tracked commodity with where it comes from', () => {
    render(<CommoditiesCard />);
    for (const c of COMMODITIES) {
      expect(screen.getByText(c.name)).toBeTruthy();
      expect(screen.getAllByText(c.from).length).toBeGreaterThan(0);
    }
  });

  it('labels its notes as samples and shows no price or daily move', () => {
    const { container } = render(<CommoditiesCard />);
    expect(screen.getByText('Illustrative commentary.')).toBeTruthy();
    expect(container.querySelector('[data-mark="sample"]')?.textContent).toBe('Sample');
    expect(screen.getByText(/notes are illustrative/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/\$\s?\d|[+-]\d+(\.\d+)?%/);
  });
});
