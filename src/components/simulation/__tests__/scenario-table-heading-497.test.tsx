// @vitest-environment jsdom
/**
 * The outcomes were a sortable six-column table (row 497 gave its headings hints and 44px taps). The drawing
 * makes them three rows, Bull, Base and Bear, in that order, each a 44px row with its result in words.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SimulationLab } from '@/components/simulation/SimulationLab';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
afterEach(cleanup);

it('keeps Bull, Base and Bear in that order as three 44px rows, with nothing to sort', () => {
  // The example: $2,000 at $100 is 20 shares, a 6% stop and a 14% target, moves of +20% and -15%, and $16.40 to buy and sell.
  const { container } = render(<SimulationLab portfolio={[]} signals={[{ symbol: 'AMD', close: 100 }] as never} />);
  expect(container.querySelector('table')).toBeNull();
  expect(screen.queryByRole('button', { name: /^Sort by/ })).toBeNull();
  const rows = [...screen.getByRole('region', { name: 'Three outcomes' }).querySelectorAll('li')];
  expect(rows.map((row) => row.textContent)).toEqual([
    'Bull · +20%+$384 if held past the target$120.00',
    'Base · 0%-$16$100.00',
    'Bear · -15%-$316 if held past the stop$85.00',
  ]);
  for (const row of rows) expect(row.firstElementChild?.className).toContain('min-h-11');
});
