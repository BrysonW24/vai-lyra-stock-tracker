// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SimulationLab } from '@/components/simulation/SimulationLab';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
afterEach(cleanup);

it('explains outcomes, keeps Bull/Base/Bear first, and sorts only chosen numeric data', () => {
  const { container } = render(<SimulationLab portfolio={[]} signals={[{ symbol: 'AMD', close: 100 }] as never} />);
  const table = container.querySelector('table')!;
  expect(table.getAttribute('class')).toContain('text-[12px]');
  expect(table.querySelector('caption')?.textContent).toContain('Bull, base and bear');
  const headings = [...table.querySelectorAll('thead th')];
  expect(headings).toHaveLength(6);
  for (const heading of headings) {
    expect(heading.getAttribute('scope')).toBe('col');
    expect(heading.getAttribute('aria-description')?.length).toBeGreaterThan(15);
  }
  expect(headings[0].querySelector('button')).toBeNull();
  expect(headings[5].querySelector('button')).toBeNull();
  expect(headings[1].className).toContain('min-h-[44px]');
  const order = () => [...table.querySelectorAll('tbody tr')].map((row) => row.querySelector('td')?.textContent?.split(' ')[0]);
  expect(order()).toEqual(['Bull', 'Base', 'Bear']);
  fireEvent.click(screen.getByRole('button', { name: 'Sort by Price move' }));
  expect(headings[1].getAttribute('aria-sort')).toBe('ascending');
  expect(order()).toEqual(['Bear', 'Base', 'Bull']);
  fireEvent.click(screen.getByRole('button', { name: /Sort by Price move, currently ascending/ }));
  expect(order()).toEqual(['Bull', 'Base', 'Bear']);
});
