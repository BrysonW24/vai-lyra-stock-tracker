// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ChartsTabs } from '@/components/charts/ChartsTabs';
import type { EconomyIndicator } from '@/lib/economy/types';

afterEach(cleanup);

const hist = (n: number) => Array.from({ length: n }, (_, k) => ({ period: `${2023 + Math.floor(k / 4)}-Q${(k % 4) + 1}`, value: 0.3 + (k % 3) * 0.1 }));
const ind = (id: string, over: Partial<EconomyIndicator> = {}): EconomyIndicator => ({
  id, label: id, value: 0.4, previous: 0.3, unit: 'percentChange', period: '2026-Q3', provenance: 'live', measures: '', agency: 'ABS',
  seriesKey: 'X', sourceUrl: 'https://abs.gov.au', history: hist(14), annual: 1.9, annualSpan: '2025-Q3 to 2026-Q3', ...over,
});

describe('the Economy tab on Production and Solo', () => {
  it('leads with the stored growth series, a range switch and rows for the other charts', () => {
    render(<ChartsTabs portfolio={null} pageMode="supabase" defaultTab="Economy" economy={[ind('gdp'), ind('gdpPerCapita'), ind('cpi')]} />);
    const text = document.body.textContent ?? '';
    expect(screen.getByTestId('economy-charts')).toBeTruthy();
    expect(text).toContain('Growth over the year');
    expect(text).toContain('+1.9%');
    expect(screen.getByRole('group', { name: /Range for/ }) ?? screen.getByLabelText(/Range for/)).toBeTruthy();
    expect(text).toContain('More economy charts');
    expect(text).not.toMatch(/example|sample|illustrative/i);
    expect(screen.getAllByRole('link').some((a) => a.getAttribute('href') === '/economy')).toBe(true);
  });

  it('keeps the plain pointer to the Economy page when the growth series could not be read', () => {
    render(<ChartsTabs portfolio={null} pageMode="supabase" defaultTab="Economy" economy={[ind('gdp', { provenance: 'unavailable', value: Number.NaN })]} />);
    expect(screen.queryByTestId('economy-charts')).toBeNull();
    expect(document.body.textContent).toContain('Live ABS and RBA figures are on the');
  });
});
