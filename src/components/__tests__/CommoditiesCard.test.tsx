// @vitest-environment jsdom
/** There is no commodity price feed, so the card must carry no price and must call its notes samples. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

it('keeps indications of missing prices visible when the list is filtered', () => {
  render(<CommoditiesCard />);
  fireEvent.click(screen.getByRole('button', { name: 'Energy' }));
  expect(screen.getByText('Crude oil')).toBeTruthy();
  expect(screen.queryByText('Gold')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Metals' }));
  expect(screen.getByText('Gold')).toBeTruthy();
  expect(screen.queryByText('Crude oil')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'AI build-out' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(COMMODITIES.filter((c) => c.ai).length);
  expect(screen.getByText('Live commodity prices are unavailable.')).toBeTruthy();
});
