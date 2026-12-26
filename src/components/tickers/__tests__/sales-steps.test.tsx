// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ProfitYear } from '@/lib/sec/profit-steps';
import type { CompanyMoney } from '@/lib/sec/read';
import { SalesStepsCard, salesSteps } from '../SalesSteps';

afterEach(cleanup);

const year = (over: Partial<ProfitYear> = {}): ProfitYear => ({ periodEnd: '2026-10-31', sales: 130e9, gross: 97e9, operating: 80.5e9, profit: 72e9, filing: { form: '10-K', filed: '2026-11-19', accession: 'A-1' }, ...over });
const read = (profit?: ProfitYear[]) => ({ state: 'ok', symbol: 'NWRB', cik: 1, readAt: '2026-12-25T00:00:00Z', figures: {}, money: { quarter: null, perShare: null, years: [], ...(profit ? { profit } : {}) } }) as unknown as CompanyMoney;
const number = (text: string) => Number(text.replace(/[^\d.-]/g, ''));
const adds = (rows: Array<{ text: string }>) => {
  const units = rows.map(({ text }) => Math.round(number(text) * 100));
  expect(units.slice(0, -1).reduce((sum, value) => sum + value, 0)).toBe(units.at(-1));
};

describe('from sales to profit', () => {
  it('prints steps that add up to the printed profit, whatever the size', () => {
    expect(salesSteps(year() as never).map(({ name, text }) => `${name} ${text}`)).toEqual(['Sales US$130.0bn', 'Making it -US$33.0bn', 'Running it -US$16.5bn', 'Tax, other -US$8.5bn', 'Profit US$72.0bn']);
    for (let run = 1; run <= 200; run += 1) {
      const sales = 10 ** (4 + (run % 9)) * (1 + Math.abs(Math.sin(run)));
      adds(salesSteps(year({ sales, gross: sales * Math.sin(run * 1.7), operating: sales * Math.sin(run * 2.9), profit: sales * Math.sin(run * 4.1) }) as never));
    }
  });

  it('says what is kept, and each dollar adds up to a hundred cents', () => {
    render(<SalesStepsCard read={read([year(), year({ periodEnd: '2025-10-31', profit: 68.9e9 })])} />);
    const card = screen.getByRole('region', { name: 'Kept from each $1 of sales' });
    expect(within(card).getByText('55c', { selector: 'p' })).toBeTruthy();
    const parts = [...within(card).getByRole('list', { name: 'Where each $1 of sales went', hidden: true }).querySelectorAll('b')].map((part) => number(part.textContent!));
    expect(parts.reduce((sum, part) => sum + part, 0)).toBe(100);
    expect(within(card).getByRole('list', { name: 'Kept, against earlier years', hidden: true }).textContent).toContain('53c');
  });

  it('shows a last line that added money as a gain', () => {
    const gain = year({ profit: 84.4e9 });
    expect(salesSteps(gain as never).at(-2)).toMatchObject({ name: 'Tax, other', text: '+US$3.9bn' });
    render(<SalesStepsCard read={read([gain])} />);
    expect(screen.getByRole('list', { name: 'Where each $1 of sales went', hidden: true }).textContent).toContain('the rest+3c');
  });

  it('shows a loss as a loss', () => {
    render(<SalesStepsCard read={read([year({ sales: 5.4e9, gross: 0.2e9, operating: -3.4e9, profit: -3.6e9 })])} />);
    const card = screen.getByRole('region', { name: 'Lost on each $1 of sales' });
    expect(card.textContent).toContain('67c');
    expect(within(card).getByText('-US$3.6bn', { selector: 'li:last-child *' })).toBeTruthy();
  });

  it('says US$ on every step, at every size, as the rest of the stock page does', () => {
    for (const sales of [3e12, 4.5e9, 60e6, 900]) {
      for (const { text } of salesSteps(year({ sales, gross: sales * 0.8, operating: sales * 0.3, profit: sales * 0.4 }) as never)) expect(text).toMatch(/^[-+]?US\$\d/);
    }
  });

  it('keeps the costs in one step when the report does not split them, and says so', () => {
    expect(salesSteps(year({ operating: null }) as never).map(({ name }) => name)).toEqual(['Sales', 'All costs', 'Profit']);
    render(<SalesStepsCard read={read([year({ operating: null })])} />);
    expect(screen.getByText(/cannot split the costs for this company yet/)).toBeTruthy();
  });

  it('says in words that sales or profit is missing, and draws nothing for accounts that were not read', () => {
    const { container, rerender } = render(<SalesStepsCard read={read([year({ profit: null })])} />);
    expect(container.textContent).toMatch(/does not give Lyra both sales and profit/);
    expect(container.textContent).not.toMatch(/\d+c/);
    for (const none of [read(), { state: 'failed', symbol: 'NWRB' } as CompanyMoney]) {
      rerender(<SalesStepsCard read={none} />);
      expect(container.textContent).toBe('');
    }
  });
});
