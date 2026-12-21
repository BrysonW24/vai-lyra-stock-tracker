// @vitest-environment jsdom
/**
 * Commodities as explore-commodities.html draws it. There is no commodity price feed, so the page carries
 * no price and calls its notes samples: the render's prices are invented examples and stay out.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommoditiesCard } from '@/components/CommoditiesCard';
import { COMMODITIES } from '@/lib/commodities';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

afterEach(cleanup);

const rows = () => within(screen.getByRole('list', { name: 'Materials' })).getAllByRole('listitem');

describe('CommoditiesCard', () => {
  it('shows five materials with where they come from, then every one on Show all', () => {
    render(<CommoditiesCard />);
    expect(rows()).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: `Show all ${COMMODITIES.length}` }));
    expect(rows()).toHaveLength(COMMODITIES.length);
    for (const c of COMMODITIES) {
      expect(screen.getByText(c.name)).toBeTruthy();
      expect(screen.getAllByText(c.from).length).toBeGreaterThan(0);
    }
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
  });

  it('says the commentary is a sample and there are no prices, and shows no price or daily move', () => {
    const { container } = render(<CommoditiesCard />);
    const notice = screen.getByRole('status');
    expect(within(notice).getByText('Sample commentary.')).toBeTruthy();
    expect(within(notice).getByText('No prices yet.')).toBeTruthy();
    expect(container.textContent).not.toMatch(/\$\s?\d|[+-]\d+(\.\d+)?%/);
  });

  it('leads with the render\'s five, in its order', () => {
    render(<CommoditiesCard />);
    expect(rows().map((li) => li.querySelector('button')?.getAttribute('aria-label'))).toEqual(
      ['Copper', 'Gold', 'Uranium', 'Natural gas', 'Lithium'].map((name) => `${name} details`),
    );
  });

  it('opens a material to its note, marked as a sample, and says when it is tied to the build-out', () => {
    render(<CommoditiesCard />);
    const copper = COMMODITIES.find((c) => c.name === 'Copper')!;
    fireEvent.click(screen.getByRole('button', { name: 'Copper details' }));
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getByText(copper.note)).toBeTruthy();
    expect(sheet.querySelector('[data-mark="sample"]')?.textContent).toBe('Sample');
    expect(within(sheet).getByText('Tied to the AI build-out.')).toBeTruthy();
    expect(within(sheet).getByText('No prices yet.')).toBeTruthy();
    expect(sheet.textContent).not.toMatch(/\$\s?\d|[+-]\d+(\.\d+)?%/);
  });
});

it('narrows the list with the chips and keeps the no-prices notice in view', () => {
  render(<CommoditiesCard />);
  fireEvent.click(screen.getByRole('button', { name: 'Energy' }));
  expect(screen.getByText('Crude oil')).toBeTruthy();
  expect(screen.queryByText('Gold')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Metals' }));
  expect(screen.getByText('Gold')).toBeTruthy();
  expect(screen.queryByText('Crude oil')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'AI build-out' }));
  const ai = COMMODITIES.filter((c) => c.ai).length;
  if (ai > 5) fireEvent.click(screen.getByRole('button', { name: `Show all ${ai}` }));
  expect(rows()).toHaveLength(ai);
  expect(screen.getByText('No prices yet.')).toBeTruthy();
});
