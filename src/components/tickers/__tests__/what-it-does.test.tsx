// @vitest-environment jsdom
/** "What it does": the company's own sentence with its report, and no card when there is none to show. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CompanyFactsRead } from '@/lib/ingestion/company-facts';
import { WhatItDoes, WhatItDoesLoading } from '../WhatItDoes';

const read = vi.hoisted(() => ({ company: vi.fn() }));
vi.mock('../read-company', () => ({ readCompany: read.company }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));

beforeEach(() => void read.company.mockReset());
afterEach(cleanup);

const does = {
  text: 'Makes robots that move and sort goods in warehouses.',
  yearEnded: '2025-12-31',
  filed: '2026-02-12',
  sourceUrl: 'https://www.sec.gov/Archives/edgar/data/1/report.htm',
  readAt: '2026-12-21T04:00:00Z',
};
const show = async (symbol: string, answer: CompanyFactsRead) => {
  read.company.mockResolvedValue(answer);
  return render(await WhatItDoes({ symbol }));
};

it('shows the sentence, and opens the report it came from', async () => {
  await show('EXA', { facts: { does } });
  expect(screen.getByRole('region', { name: 'What it does' }).textContent).toContain(does.text);
  const report = screen.getByRole('link', { name: 'Written from its annual report for the year to 31 Dec 2025' });
  expect(report.getAttribute('href')).toBe(does.sourceUrl);
  expect(report.getAttribute('target')).toBe('_blank');
});

it('gives the day the report was filed when its year is not known', async () => {
  await show('EXA', { facts: { does: { ...does, yearEnded: undefined } } });
  expect(screen.getByRole('link', { name: 'Written from its annual report, filed 12 Feb 2026' })).toBeTruthy();
});

it.each(['EXA', 'EXA.AX'])('draws nothing for %s with no sentence certain enough', async (symbol) => {
  expect((await show(symbol, { facts: {} })).container.innerHTML).toBe('');
});

it('still shows the sentence when only the rank by size could not be read', async () => {
  await show('EXA', { facts: { does }, unread: 'rank' });
  expect(screen.getByText(does.text)).toBeTruthy();
});

it('says a failed read did not load, and offers to try again', async () => {
  await show('EXA', { facts: {}, unread: 'all' });
  expect(screen.getByRole('alert').textContent).toContain('What this company does did not load.');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});

it('credits Wikipedia, with a link to the article, for an ASX company that has a sentence', async () => {
  await show('EXA.AX', { facts: { does: { text: 'Builds batteries for the power grid.', sourceUrl: 'https://en.wikipedia.org/wiki/Example', readAt: does.readAt } } });
  expect(screen.getByRole('region', { name: 'What it does' }).textContent).toBe('What it doesBuilds batteries for the power grid.From Wikipedia');
  expect(screen.getByRole('link', { name: 'From Wikipedia' }).getAttribute('href')).toBe('https://en.wikipedia.org/wiki/Example');
});

it('holds its place, marked busy, while the facts are read', () => {
  render(<WhatItDoesLoading />);
  expect(screen.getByRole('region', { name: 'What it does' }).getAttribute('aria-busy')).toBe('true');
});
