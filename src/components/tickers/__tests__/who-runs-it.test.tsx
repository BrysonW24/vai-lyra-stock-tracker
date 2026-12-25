// @vitest-environment jsdom
/** "Who runs it" and "Who is buying and selling": roles never names, filed days, and a plain answer when there is nothing. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompanyFacts, CompanyFactsRead } from '@/lib/ingestion/company-facts';
import { WhoRunsIt, WhoRunsItLoading } from '../WhoRunsIt';
import { initials, monthStrip, readSpan, spanWords } from '../who-runs-it';

const read = vi.hoisted(() => ({ company: vi.fn(), big: vi.fn() }));
vi.mock('../read-company', () => ({ readCompany: read.company }));
vi.mock('../read-big-investors', () => ({ readBigInvestors: read.big }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));

beforeEach(() => {
  read.company.mockReset();
  read.big.mockReset().mockResolvedValue({ rows: [], failed: false });
});
afterEach(cleanup);

const SEC = 'https://www.sec.gov/Archives/edgar/data/7/';
const runs: NonNullable<CompanyFacts['runs']> = {
  name: 'Marcus Hale', filed: '2026-12-10', sourceUrl: `${SEC}a.xml`, wikidataUrl: 'https://www.wikidata.org/wiki/Q2', readAt: '2026-12-21T04:00:00Z',
  wikipediaUrl: 'https://en.wikipedia.org/wiki/Marcus_Hale', linkedinUrl: 'https://www.linkedin.com/in/marcushale/',
};
const month = (name: string, bought: number, sold: number) => ({ month: name, bought, sold, soldOnPlan: 0, byRole: [] });
const insiders: NonNullable<CompanyFacts['insiders']> = {
  from: '2026-01', to: '2026-12', sourceUrl: SEC, readAt: '2026-12-21T04:00:00Z',
  months: [month('2026-03', 500, 900), month('2026-10', 0, 330_000), month('2026-12', 1_000_000, 0)],
  latest: [
    { role: 'officer', side: 'bought', filed: '2026-12-10', usd: 1_000_000, shares: 12_000, onPlan: false, sourceUrl: `${SEC}dec-index.htm` },
    { role: 'director', side: 'sold', filed: '2026-10-14', usd: 330_000, shares: 4_000, onPlan: true, sourceUrl: `${SEC}oct-index.htm` },
  ],
};
const show = async (facts: CompanyFacts, more: Partial<CompanyFactsRead> = {}, symbol = 'EXA') => {
  read.company.mockResolvedValue({ facts, ...more });
  return render(await WhoRunsIt({ symbol, companyName: 'Northwind Robotics' }));
};
const headings = () => screen.getAllByRole('heading').map((heading) => heading.textContent);
const link = (name: string | RegExp) => screen.getByRole('link', { name }).getAttribute('href');

describe('who runs it', () => {
  it('names the chief executive, with both links', async () => {
    await show({ runs });
    expect(headings()).toEqual(['Who runs it']);
    expect(screen.getByText('Marcus Hale')).toBeTruthy();
    expect(screen.getByText('Chief executive of Northwind Robotics')).toBeTruthy();
    expect([link('Wikipedia'), link('LinkedIn')]).toEqual([runs.wikipediaUrl, runs.linkedinUrl]);
    expect(link('Named in an SEC filing on 10 Dec 2026')).toBe(runs.sourceUrl);
    expect(link('Wikidata')).toBe(runs.wikidataUrl);
    expect(screen.getByText('MH')).toBeTruthy();
  });

  it('with no pages: no Wikipedia button, and a LinkedIn search for the name', async () => {
    await show({ runs: { ...runs, wikipediaUrl: undefined, linkedinUrl: undefined, coChief: true } });
    expect(screen.getByText('MH')).toBeTruthy();
    expect(screen.getByText('Co-chief executive of Northwind Robotics')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Wikipedia' })).toBeNull();
    expect(link('Find on LinkedIn')).toBe('https://www.linkedin.com/search/results/people/?keywords=Marcus+Hale+Northwind+Robotics');
  });
});

describe('who is buying and selling', () => {
  it('gives the newest purchase and sale by role, says they were filed, and opens each filing', async () => {
    const { container } = await show({ runs, insiders });
    expect(headings()).toEqual(['Who runs it', 'Who is buying and selling']);
    const bought = screen.getByRole('link', { name: /An officer bought/ });
    expect(bought.textContent).toBe('An officer boughtFiled 10 Dec · SECUS$1.0m12,000 shares');
    expect(bought.getAttribute('href')).toBe(`${SEC}dec-index.htm`);
    expect(screen.getByRole('link', { name: /A director sold/ }).textContent).toBe('A director sold on a planFiled 14 Oct · SECUS$330k4,000 shares');
    expect(screen.getByText('On a plan means the sale was arranged in advance.')).toBeTruthy();
    expect(screen.getByText('Filed Jan to Dec 2026')).toBeTruthy();
    expect(within(container).getByRole('img', { name: 'Filed Jan to Dec 2026: bought and sold in Mar, sold in Oct, bought in Dec' })).toBeTruthy();
  });

  it('draws twelve equal months, one of them half and half', () => {
    const { parts } = monthStrip(insiders);
    expect(parts.reduce((sum, part) => sum + part.share, 0)).toBe(12);
    expect(parts.filter((part) => part.tone === 'off')).toHaveLength(9);
    expect(parts.filter((part) => part.name.startsWith('2026-03')).map((part) => part.share)).toEqual([0.5, 0.5]);
  });

  it('covers twelve months across two years', () => {
    expect(spanWords('2026-02', '2027-01')).toBe('Feb 2026 to Jan 2027');
    expect(monthStrip({ ...insiders, from: '2026-02', to: '2027-01' }).parts.reduce((sum, part) => sum + part.share, 0)).toBe(12);
  });

  it('shows a sale whose price is only in a footnote, with no amount, and fills its month', async () => {
    const { container } = await show({ insiders: {
      ...insiders,
      months: [{ ...month('2026-10', 330_000, 0), boughtNoPrice: 1 }, { ...month('2026-12', 0, 0), soldNoPrice: 1 }],
      latest: [
        { role: 'officer', side: 'sold', filed: '2026-12-10', usd: 0, shares: 0, sharesNoPrice: 5_000, onPlan: false, sourceUrl: SEC },
        { role: 'director', side: 'bought', filed: '2026-10-14', usd: 330_000, shares: 4_000, sharesNoPrice: 1_000, onPlan: false, sourceUrl: SEC },
      ],
    } });
    expect(screen.getByRole('link', { name: /An officer sold/ }).textContent).toBe('An officer soldFiled 10 Dec · SECNo price5,000 shares');
    expect(screen.getByRole('link', { name: /A director bought/ }).textContent).toBe('A director boughtFiled 14 Oct · SECUS$330k4,000 shares');
    expect(screen.getByText('No price means the filing gives it only in a footnote.')).toBeTruthy();
    expect(screen.getByText('US$330k leaves out 1,000 shares with a price only in a footnote.')).toBeTruthy();
    expect(within(container).getByRole('img', { name: 'Filed Jan to Dec 2026: bought in Oct, sold in Dec' })).toBeTruthy();
  });

  it('says the same footnote once when two people filed the same trade', async () => {
    const trade = { side: 'bought' as const, filed: '2026-10-14', usd: 330_000, shares: 4_000, sharesNoPrice: 1_000, onPlan: false, sourceUrl: SEC };
    await show({ insiders: { ...insiders, latest: [{ role: 'officer', ...trade }, { role: 'director', ...trade }] } });
    expect(screen.getAllByRole('link', { name: /An officer bought|A director bought/ })).toHaveLength(2);
    expect(screen.getAllByText('US$330k leaves out 1,000 shares with a price only in a footnote.')).toHaveLength(1);
  });

  it('says so in one row, with no strip, when a year has no trades', async () => {
    await show({ insiders: { ...insiders, months: [], latest: [] } });
    expect(headings()).toEqual(['Who is buying and selling']);
    // Read at 3pm on 21 December in Sydney.
    const row = screen.getByRole('link', { name: /No buying or selling we could read/ });
    expect(row.textContent).toBe('No buying or selling we could readSEC filings, Jan to 21 Dec 2026');
    expect(row.getAttribute('href')).toBe(SEC);
    expect(readSpan({ ...insiders, from: '2026-02', readAt: '2027-01-04T20:00:00Z' })).toBe('Feb 2026 to 5 Jan 2027');
    expect(screen.queryByRole('img')).toBeNull();
  });
});

describe('big investors', () => {
  const rows = [
    { id: 'a', title: 'Harbourline Capital added', meta: 'Big investor · quarter to 30 Sep', value: '1.2m shares', href: `${SEC}h-index.htm` },
    { id: 'b', title: 'Kestrel Partners held', meta: 'Big investor · on 30 Sep', value: '42.6m shares' },
  ];

  it('end the card, after the insiders, and open their own filings', async () => {
    read.big.mockResolvedValue({ rows, failed: false });
    await show({ runs, insiders });
    const names = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(names.slice(-2)).toEqual(['Harbourline Capital addedBig investor · quarter to 30 Sep1.2m shares', 'Kestrel Partners heldBig investor · on 30 Sep42.6m shares']);
    expect(within(screen.getByRole('list', { name: 'Big investors' })).getAllByRole('listitem')).toHaveLength(2);
    expect(link(/Harbourline Capital added/)).toBe(`${SEC}h-index.htm`);
  });

  it('are the card on their own when nothing else is known yet', async () => {
    read.big.mockResolvedValue({ rows, failed: false });
    await show({});
    expect(headings()).toEqual(['Who is buying and selling']);
    expect(within(screen.getByRole('list', { name: 'Big investors' })).getAllByRole('listitem')).toHaveLength(2);
  });

  it('say they did not load, and never that nobody holds it', async () => {
    read.big.mockResolvedValue({ rows: [], failed: true });
    await show({ insiders });
    expect(screen.getByText('What big investors hold did not load.')).toBeTruthy();
  });

  it('say they did not load when nothing else is known either, where the card used to be left out', async () => {
    read.big.mockResolvedValue({ rows: [], failed: true });
    await show({});
    expect(headings()).toEqual(['Who is buying and selling']);
    expect(screen.getByText('What big investors hold did not load.')).toBeTruthy();
  });

  it('say so under who runs it as well', async () => {
    read.big.mockResolvedValue({ rows: [], failed: true });
    await show({ runs });
    expect(headings()).toEqual(['Who runs it', 'Who is buying and selling']);
    expect(screen.getByText('What big investors hold did not load.')).toBeTruthy();
  });
});

describe('when there is nothing to show', () => {
  it('draws nothing for a US company with neither fact', async () => {
    expect((await show({ does: undefined })).container.innerHTML).toBe('');
  });

  it('says a failed read did not load', async () => {
    await show({}, { unread: 'all' });
    expect(screen.getByRole('alert').textContent).toContain('Who runs this company did not load.');
  });

  it('draws no card for an ASX company, and reads nothing', async () => {
    expect((await show({ runs, insiders }, {}, 'EXA.AX')).container.innerHTML).toBe('');
    expect(read.company).not.toHaveBeenCalled();
    expect(read.big).not.toHaveBeenCalled();
  });

  it('holds its place, marked busy, while the facts are read', () => {
    render(<WhoRunsItLoading />);
    expect(screen.getByRole('region', { name: 'Who runs it' }).getAttribute('aria-busy')).toBe('true');
  });
});

it.each([['Marcus Hale', 'MH'], ['Lisa T. Su', 'LS'], ['Élodie', 'É'], ['Dana van der Whitlock', 'DW']])('writes %s as %s', (name, letters) => {
  expect(initials(name)).toBe(letters);
});
