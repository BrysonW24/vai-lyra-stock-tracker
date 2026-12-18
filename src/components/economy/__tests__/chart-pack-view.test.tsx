// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ChartPackView, packTotals } from '@/components/economy/ChartPackView';
import { JUNE_2026, indicator } from '@/lib/economy/__tests__/fixtures';
import { readEconomy } from '@/lib/economy/read';

afterEach(cleanup);

const read = () => readEconomy(JUNE_2026);

it('lists the 17 sections with how many Lyra draws, and the edition it maps', () => {
  const { container } = render(<ChartPackView read={read()} today="2026-12-18" />);
  const text = container.textContent ?? '';
  const { drawn, total } = packTotals();
  expect(text).toContain('RBA Chart Pack');
  expect(text).toContain('released 9 Dec 2026');
  expect(text).toContain('10 Feb 2027');
  expect(text).toContain(`${drawn}of ${total} charts`);
  const sections = container.querySelectorAll('a[href^="/economy/chart-pack?section="]');
  expect(sections).toHaveLength(17);
  for (const link of sections) expect(link.className).toContain('min-h-11');
  expect(container.querySelector('a[href="https://www.rba.gov.au/chart-pack/pdf/chart-pack.pdf"]')).toBeTruthy();
});

it('opens a section: drawn charts with their credit, and the ones not drawn with the reason', () => {
  const { container } = render(<ChartPackView read={read()} today="2026-12-18" section="australian-inflation" />);
  const text = container.textContent ?? '';
  expect(text).toContain('2 of 3 charts drawn by Lyra');
  expect(text).toContain('Consumer Price Inflation');
  expect(text).toContain('Lyra’s own drawing, not the RBA’s.');
  expect(text).toContain('RBA Chart Pack: Consumer Price Inflation');
  expect(text).toContain('1 chart Lyra does not draw');
  expect(text).toContain('Tradable and Non-tradable Inflation');
  expect(text).toContain('Not drawn yet.');
});

it('says a private chart is private, and shows Not available for a figure that did not load', () => {
  const world = render(<ChartPackView read={read()} today="2026-12-18" section="world-economy" />);
  expect(world.container.textContent).toContain('Lyra draws none of this section');
  expect(world.container.textContent).toContain('Built on private or paid data');
  world.unmount();
  const missing = readEconomy(JUNE_2026.map((i) => i.id === 'cashRate' ? indicator('cashRate', { provenance: 'unavailable' }) : i));
  const rates = render(<ChartPackView read={missing} today="2026-12-18" section="interest-rates" />);
  expect(rates.container.textContent).toContain('Not available');
});

it('says a newer pack is due once the mapped edition has gone by', () => {
  const { container } = render(<ChartPackView read={read()} today="2027-02-11" />);
  expect(container.textContent).toContain('A newer pack');
  expect(container.textContent).not.toContain('Next pack');
});
