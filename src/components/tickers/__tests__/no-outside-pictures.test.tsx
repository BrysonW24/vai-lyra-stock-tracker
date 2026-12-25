/** @vitest-environment jsdom */
/** The company cards ask no site but Lyra for anything as the page opens, even when a picture is on file. */
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { readCompanyFacts, type FactsDb } from '@/lib/ingestion/company-facts';
import { MoneyOnPage } from '../MoneyOnPage';
import { WhatItDoes } from '../WhatItDoes';
import { WhoRunsIt } from '../WhoRunsIt';

const mocks = vi.hoisted(() => ({ company: vi.fn(), money: vi.fn() }));
vi.mock('../read-company', () => ({ readCompany: mocks.company }));
vi.mock('@/lib/sec/read', () => ({ readCompanyMoney: mocks.money }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));

const NOW = new Date('2026-12-24T08:00:00Z');
const SEC = 'https://www.sec.gov/Archives/edgar/data/7/a.htm';
const row = (fact: string, value: unknown) => ({ symbol: 'NWR', fact, value, source_url: SEC, as_of: '2026-12-10', read_at: '2026-12-22T08:00:00Z' });
const STORED = [
  row('does', { text: 'Makes robots.', period: '2025-12-31' }),
  row('runs', { name: 'Marcus Hale', wikidata: 'Q2', wikipedia: 'Marcus_Hale', photo: { file: 'Marcus Hale.jpg', licence: 'CC BY 2.0', credit: 'A. Sample' } }),
  row('insiders', { from: '2026-01', to: '2026-12', months: { '2026-12': { o: [0, 5000, 0] } }, latest: [] }),
];

/** Every address a browser would ask for without a press: pictures, frames, sheets, preloads and drawn backgrounds. */
function loads(html: Element): string[] {
  const named = [...html.querySelectorAll('[src], [srcset], [poster], link[href], image, use, object[data]')].flatMap((el) =>
    ['src', 'srcset', 'poster', 'href', 'xlink:href', 'data'].map((name) => el.getAttribute(name) ?? ''),
  );
  const drawn = [...html.querySelectorAll('[style]')].map((el) => el.getAttribute('style')!).filter((style) => style.includes('url('));
  return [...named, ...drawn].filter((address) => /(^|[^:\w])(https?:)?\/\//.test(address));
}

it('has no address outside Lyra on any card, nor in what the cards are given', async () => {
  const query = { select: () => query, eq: () => query, in: () => query, limit: () => query, then: (done: (answer: unknown) => unknown) => Promise.resolve({ data: STORED, error: null }).then(done) };
  const db: FactsDb = { from: (table) => (table === 'company_facts' ? query : null) };
  const read = await readCompanyFacts(db, 'NWR', { now: NOW });
  expect(Object.keys(read.facts).sort()).toEqual(['does', 'insiders', 'runs']);
  expect(JSON.stringify(read)).not.toMatch(/commons|wikimedia|\.jpg/i);

  mocks.company.mockResolvedValue(read);
  mocks.money.mockResolvedValue({
    state: 'ok', symbol: 'NWR', cik: 7, readAt: '2026-12-25T00:00:00Z',
    figures: { periodEnd: '2025-12-31', filed: '2026-02-10', form: '10-K', revenue: 115e6, revenueGrowth: 37, grossMargin: 40, operatingMargin: 10, netIncome: 60e6, freeCashFlow: 5e6, cash: 90e6, longTermDebt: null, sharesGrowth: 9 },
    money: { quarter: null, perShare: null, years: [{ periodEnd: '2025-12-31', sales: 115e6, filing: null }] },
  });
  const cards = await Promise.all([WhatItDoes({ symbol: 'NWR' }), WhoRunsIt({ symbol: 'NWR', companyName: 'Northwind Robotics' }), MoneyOnPage({ symbol: 'NWR' })]);
  const { container } = render(<>{cards.map((card, index) => <div key={index}>{card}</div>)}</>);
  for (const name of ['What it does', 'Who runs it', 'How it makes money']) expect(screen.getByRole('region', { name })).toBeTruthy();
  expect(container.textContent).toContain('MH');
  expect(loads(container)).toEqual([]);
  // The check itself sees an outside picture when there is one.
  container.insertAdjacentHTML('beforeend', '<img src="https://example.org/a.jpg"><i style="background:url(//example.org/b.jpg)"></i>');
  expect(loads(container)).toHaveLength(2);
});
