// @vitest-environment jsdom
/** "Where it sits": town, exchange and place by size, each with its source, and nothing made up when one is missing. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RankAnswer, SizeRank } from '@/lib/ingestion/size-rank';
import { WhereItSits, WhereItSitsLoading } from '../WhereItSits';
import { exchangeWords, industryWords, placeWords, pricesWords, worthWords } from '../where-it-sits';

const read = vi.hoisted(() => ({ company: vi.fn(), rank: vi.fn() }));
vi.mock('../read-company', () => ({ readCompany: read.company }));
vi.mock('@/lib/ingestion/size-rank', () => ({ readSizeRank: read.rank }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));

beforeEach(() => { read.company.mockReset(); read.rank.mockReset(); });
afterEach(cleanup);

const SEC = 'https://www.sec.gov/cgi-bin/browse-edgar?CIK=7';
const sits = { town: 'Pittsburgh', state: 'PA', country: 'United States', sourceUrl: SEC, readAt: '2026-12-21T04:00:00Z' };
const rank: SizeRank = { place: 2, of: 6, withoutSize: 0, industry: 'Industrial Machinery', usd: 9.6e9, sharesOn: '2026-10-30', pricesOn: { from: '2026-12-23', to: '2026-12-24' } };
const show = async (company: object, answer: RankAnswer | 'unread', exchange: string | null = 'NasdaqGS') => {
  read.company.mockResolvedValue(company);
  read.rank.mockResolvedValue(answer);
  return render(await WhereItSits({ symbol: 'NWR', exchange, tickers: [], signals: [] }));
};
const card = () => screen.getByRole('region', { name: 'Where it sits' }).textContent;

it('gives the town, the exchange, the place and the size, with the day and source of each', async () => {
  await show({ facts: { sits } }, { rank });
  expect(card()).toContain('Pittsburgh, United States · Nasdaq');
  expect(card()).toContain('2nd largest of 6 companies Lyra scans in industrial machinery, worth US$9.6bn');
  expect(card()).toContain('Address from SEC, read 21 Dec 2026');
  expect(card()).toContain('the shares it reported on 30 Oct 2026');
  expect(screen.getByText('Prices compared are from Wed 23 Dec to Thu 24 Dec')).toBeTruthy();
  expect(screen.getByText('Industry named by SEC')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Address from SEC' }).getAttribute('href')).toBe(SEC);
});

it('draws one part a company on the bar, and colours only this one', async () => {
  await show({ facts: { sits } }, { rank });
  const parts = [...screen.getByRole('img', { name: /2nd largest of 6/ }).querySelectorAll('span, i, div')].filter((part) => part.children.length === 0);
  expect(parts).toHaveLength(6);
  expect(parts.map((part) => !part.className.includes('border-line-strong'))).toEqual([false, true, false, false, false, false]);
});

it('says the count is only of companies with a known size when some have none', async () => {
  await show({ facts: { sits } }, { rank: { ...rank, withoutSize: 3 } });
  expect(card()).toContain('2nd largest of the 6 companies whose size Lyra knows in industrial machinery');
});

it('shows the town alone when there is nothing to compare it with', async () => {
  await show({ facts: { sits } }, null);
  expect(card()).toBe('Where it sitsPittsburgh, United States · NasdaqAddress from SEC, read 21 Dec 2026');
  expect(screen.queryByRole('img')).toBeNull();
});

it.each([
  [{ noSize: 'share_classes' } as const, 'No place by size: more than one kind of share, and the count for this one is not known.'],
  ['unread' as const, 'Its place by size did not load.'],
])('says why there is no place (%o)', async (answer, words) => {
  await show({ facts: { sits } }, answer);
  expect(card()).toContain(words);
  expect(card()).not.toContain('US$');
});

it('has no card when neither a town nor a place is known, and says so when the read failed', async () => {
  expect((await show({ facts: {} }, null)).container.innerHTML).toBe('');
  cleanup();
  await show({ facts: {}, unread: 'all' }, null);
  expect(screen.getByRole('alert').textContent).toContain('Where this company sits did not load.');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});

it('holds its place while it loads', () => {
  render(<WhereItSitsLoading />);
  expect(screen.getByRole('region', { name: 'Where it sits' }).getAttribute('aria-busy')).toBe('true');
});

it('words places, exchanges, industries and sizes as a reader would', () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 111].map(placeWords)).toEqual(['Largest', '2nd largest', '3rd largest', '4th largest', '11th largest', '12th largest', '13th largest', '21st largest', '22nd largest', '111th largest']);
  expect(['NASDAQ', 'NasdaqGM', 'NYSE', 'Unknown', '', null].map(exchangeWords)).toEqual(['Nasdaq', 'Nasdaq', 'NYSE', null, null, null]);
  expect(['Services-Prepackaged Software', 'Retail-Eating Places', 'Semiconductors & Related Devices'].map(industryWords)).toEqual(['prepackaged software', 'retail eating places', 'semiconductors & related devices']);
  expect(pricesWords({ from: '2026-12-24', to: '2026-12-24' })).toBe('Prices compared are from Thu 24 Dec');
  expect(pricesWords(null)).toBe('The day of some of the prices compared is not known');
  expect([9.6e9, 3.46e12, 9.996e11].map(worthWords)).toEqual(['US$9.6bn', 'US$3.5tn', 'US$1.0tn']);
});
