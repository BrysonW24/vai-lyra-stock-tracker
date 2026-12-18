// @vitest-environment jsdom
/**
 * /charts: "Open the Economy page" under the economy charts is a whole tap. It was the bare link text,
 * 34px tall on a phone and 15px with a mouse (Lyra-walk, live 0.517.0). It now has the padding the
 * other Economy links on /charts have: about 44px tall at every width, the line itself unchanged.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { EconomyCharts } from '@/components/charts/EconomyCharts';
import type { EconomyIndicator } from '@/lib/economy/types';

afterEach(cleanup);

const hist = (n: number) => Array.from({ length: n }, (_, k) => ({ period: `${2023 + Math.floor(k / 4)}-Q${(k % 4) + 1}`, value: 0.3 + (k % 3) * 0.1 }));
const ind = (id: string): EconomyIndicator => ({
  id, label: id, value: 0.4, previous: 0.3, unit: 'percentChange', period: '2026-Q3', provenance: 'live', measures: '', agency: 'ABS',
  seriesKey: 'X', sourceUrl: 'https://abs.gov.au', history: hist(14), annual: 1.9, annualSpan: '2025-Q3 to 2026-Q3',
});

it('gives "Open the Economy page" a 44px tap at every width, like the other Economy links', () => {
  render(<EconomyCharts indicators={[ind('gdp'), ind('cpi')]} />);
  const link = screen.getByText('Open the Economy page').closest('a')!;
  expect(link.getAttribute('href')).toBe('/economy');
  const classes = link.className.split(' ');
  // 15px above and below a 12px line is about 44px; inline, so the sentence does not move.
  expect(classes).toEqual(expect.arrayContaining(['inline', 'py-[15px]', '[box-decoration-break:clone]']));
  expect(classes.some((c) => /^(sm|md|lg|max-sm|max-md):py-/.test(c))).toBe(false);
});
