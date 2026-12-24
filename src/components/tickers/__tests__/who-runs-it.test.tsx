// @vitest-environment jsdom
/** "Who runs it" and "Who is buying and selling": roles never names, filed days, and a plain answer when there is nothing. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompanyFacts, CompanyFactsRead } from '@/lib/ingestion/company-facts';
import { WhoRunsIt, WhoRunsItLoading } from '../WhoRunsIt';
import { initials, monthStrip, spanWords } from '../who-runs-it';

const read = vi.hoisted(() => ({ company: vi.fn() }));
vi.mock('../read-company', () => ({ readCompany: read.company }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));

beforeEach(() => void read.company.mockReset());
afterEach(cleanup);

const SEC = 'https://www.sec.gov/Archives/edgar/data/7/';
const runs: NonNullable<CompanyFacts['runs']> = {
  name: 'Marcus Hale', filed: '2026-12-10', sourceUrl: `${SEC}a.xml`, wikidataUrl: 'https://www.wikidata.org/wiki/Q2', readAt: '2026-12-21T04:00:00Z',
  wikipediaUrl: 'https://en.wikipedia.org/wiki/Marcus_Hale', linkedinUrl: 'https://www.linkedin.com/in/marcushale/',
  photo: { file: 'Marcus Hale & co.jpg', licence: 'CC BY 2.0', licenceUrl: 'https://creativecommons.org/licenses/by/2.0/', credit: 'A. Sample', pageUrl: 'https://commons.wikimedia.org/wiki/File:Marcus_Hale_%26_co.jpg' },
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
  it('names the chief executive, with both links and the photo\'s credit', async () => {
    const { container } = await show({ runs });
    expect(headings()).toEqual(['Who runs it']);
    expect(screen.getByText('Marcus Hale')).toBeTruthy();
    expect(screen.getByText('Chief executive of Northwind Robotics')).toBeTruthy();
    expect([link('Wikipedia'), link('LinkedIn')]).toEqual([runs.wikipediaUrl, runs.linkedinUrl]);
    const photo = container.querySelector('img')!;
    expect(photo.getAttribute('src')).toBe('https://commons.wikimedia.org/wiki/Special:FilePath/Marcus_Hale_%26_co.jpg?width=250');
    expect(photo.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(screen.getByText(/^Photo:/).textContent).toBe('Photo: A. Sample, CC BY 2.0, via Wikimedia Commons, cropped');
    expect([link('CC BY 2.0'), link('Wikimedia Commons')]).toEqual([runs.photo!.licenceUrl, runs.photo!.pageUrl]);
  });

  it('shows initials and no credit when the photo does not load', async () => {
    const { container } = await show({ runs });
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('MH')).toBeTruthy();
    expect(screen.queryByText(/^Photo:/)).toBeNull();
  });

  it('with no photo and no pages: initials, no Wikipedia button, and a LinkedIn search for the name', async () => {
    await show({ runs: { ...runs, photo: undefined, wikipediaUrl: undefined, linkedinUrl: undefined, coChief: true } });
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

  it('says so in one row, with no strip, when a year has no trades', async () => {
    await show({ insiders: { ...insiders, months: [], latest: [] } });
    expect(headings()).toEqual(['Who is buying and selling']);
    expect(screen.getByText('No share trades filed')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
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

  it('says what Lyra does not have for an ASX company, and reads nothing', async () => {
    await show({}, {}, 'EXA.AX');
    expect(screen.getByText("Lyra can't say who runs this company, or what its directors buy and sell.")).toBeTruthy();
    expect(read.company).not.toHaveBeenCalled();
  });

  it('holds its place, marked busy, while the facts are read', () => {
    render(<WhoRunsItLoading />);
    expect(screen.getByRole('region', { name: 'Who runs it' }).getAttribute('aria-busy')).toBe('true');
  });
});

it.each([['Marcus Hale', 'MH'], ['Lisa T. Su', 'LS'], ['Élodie', 'É'], ['Dana van der Whitlock', 'DW']])('writes %s as %s', (name, letters) => {
  expect(initials(name)).toBe(letters);
});
