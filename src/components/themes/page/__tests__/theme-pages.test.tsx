// @vitest-environment jsdom
/** The ten-part theme page: every tile opens its part, every row that goes nowhere is not a link, and nothing live is made up. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getThemeFacts, PARTS } from '@/lib/theme-facts';
import { getThemeCompanies } from '@/lib/world-radar';

let scan: { signals: { symbol: string; score: number }[]; unavailable?: boolean } = { signals: [] };
class NotAPage extends Error {}
vi.mock('next/navigation', async (real) => ({ ...(await real<typeof import('next/navigation')>()), notFound: () => { throw new NotAPage(); } }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => scan }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/lib/investor-filings', () => ({ getInvestorsRead: async () => ({ investors: [], failed: false }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/twin/TwinCaptureBeacon', () => ({ TwinCaptureBeacon: () => null }));

import ThemeDetailPage from '@/app/themes/[slug]/page';
import ThemeIdeaPage from '@/app/themes/[slug]/idea/page';
import PartPage, { generateMetadata, generateStaticParams } from '@/app/themes/[slug]/[part]/page';
import AllPage, { generateStaticParams as allParams } from '@/app/themes/[slug]/[part]/all/page';

const params = (part: string, slug = 'cybersecurity') => ({ params: Promise.resolve({ slug, part }) });
const openPart = async (part: string) => render(await PartPage(params(part)));
const openAll = async (part: string) => render(await AllPage(params(part)));
const listed = getThemeCompanies('cybersecurity').length;
afterEach(() => { cleanup(); scan = { signals: [] }; });

describe('the ten tiles', () => {
  it("counts the app's own companies and opens every part in turn", async () => {
    render(await ThemeDetailPage({ params: Promise.resolve({ slug: 'cybersecurity' }) }));
    expect(screen.getByRole('heading', { level: 1, name: 'Cybersecurity' })).toBeTruthy();
    expect(screen.getByText(`${listed} companies · 6 funds`)).toBeTruthy();
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['/themes', ...PARTS.map(({ id }) => `/themes/cybersecurity/${id}`)]);
    expect(screen.getByRole('link', { name: /Companies/ }).textContent).toContain(`${listed} on Lyra's list`);
  });

  it('leaves a theme with no approved facts on its own page', async () => {
    render(await ThemeDetailPage({ params: Promise.resolve({ slug: 'robotics-automation' }) }));
    expect(screen.getByText('The idea')).toBeTruthy();
    await expect(PartPage(params('funds', 'robotics-automation'))).rejects.toBeInstanceOf(NotAPage);
    await expect(ThemeIdeaPage({ params: Promise.resolve({ slug: 'robotics-automation' }) })).rejects.toBeInstanceOf(NotAPage);
  });
});

describe('one part opened', () => {
  it('builds a page for each part and each longer list, and no other address', async () => {
    expect(generateStaticParams()).toHaveLength(10);
    expect(allParams().map(({ part }) => part)).toEqual(['companies', 'who-runs-them', 'funds', 'money-going-in', 'what-could-go-wrong']);
    await expect(PartPage(params('made-up'))).rejects.toBeInstanceOf(NotAPage);
    await expect(AllPage(params('market-now'))).rejects.toBeInstanceOf(NotAPage);
    expect(await generateMetadata(params('funds'))).toEqual({ title: 'Funds: Cybersecurity' });
  });

  it.each(PARTS.map(({ id, name }, at) => [id, name, at] as const))('%s says where it is, where its facts came from, and what is next', async (id, name, at) => {
    const { container } = await openPart(id);
    expect(screen.getByRole('heading', { level: 1, name })).toBeTruthy();
    expect(screen.getByText(`${at + 1} of 10`)).toBeTruthy();
    const from = container.querySelector('details')!;
    expect(from.querySelector('summary')!.textContent).toContain('checked 25 Dec 2026');
    expect(within(from).getAllByRole('link', { hidden: true }).length).toBeGreaterThan(0);
    const next = PARTS[at + 1];
    expect(screen.queryByRole('link', { name: /^Next: / })?.getAttribute('href') ?? null).toBe(next ? `/themes/cybersecurity/${next.id}` : null);
    // Nothing on it says there is a live part that is missing.
    expect(container.textContent).not.toMatch(/example|not built|coming soon/i);
  });

  it('opens a stock page only for a company Lyra scans', async () => {
    scan = { signals: [{ symbol: 'PANW', score: 60 }] };
    const stocks = (container: HTMLElement) => [...container.querySelectorAll('a[href^="/tickers/"]')].map((link) => link.getAttribute('href'));
    expect(stocks((await openPart('companies')).container)).toEqual(['/tickers/PANW']);
    cleanup();
    expect(stocks((await openPart('who-runs-them')).container)).toEqual(['/tickers/PANW']);
    cleanup();
    scan = { signals: [], unavailable: true };
    expect(stocks((await openPart('companies')).container)).toEqual([]);
  });

  it('shows one kind of money at a time, and each deal that is only agreed as not finished', async () => {
    await openPart('money-going-in');
    expect(screen.getByText('Agreed, not finished')).toBeTruthy();
    const government = screen.getByText('A$89.3M');
    expect(government.closest('[hidden]')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Governments' }));
    expect(government.closest('[hidden]')).toBeNull();
    expect(screen.getByText('Agreed, not finished').closest('[hidden]')).toBeTruthy();
    cleanup();
    await openAll('money-going-in');
    expect(screen.getAllByText('Not finished')).toHaveLength(2);
    expect(screen.getAllByText('Finished')).toHaveLength(5);
  });

  it('says which way each government went in words as well as colour, under its own headline', async () => {
    const { container } = await openPart('money-going-in');
    const headline = screen.getByText('2 up, 2 down');
    const rows = [...headline.closest('section')!.querySelectorAll('li')].map((item) => item.textContent);
    expect(rows).toEqual([expect.stringMatching(/^Up:Australia/), expect.stringMatching(/^Up:United Kingdom/), expect.stringMatching(/^Down:United States/), expect.stringMatching(/^Down:European Union/)]);
    // Only these four rows carry a direction: no other row on the part gains an arrow by accident.
    expect([...container.querySelectorAll('li')].filter((item) => /^(Up|Down):/.test(item.textContent ?? ''))).toHaveLength(4);
  });

  it('says once, under both years, what the counted rounds leave out', async () => {
    await openPart('money-going-in');
    const card = screen.getByText('Counted by Pinpoint Search Group, a recruiting firm').closest('section')!;
    expect(card.querySelector('p:last-child')!.textContent).toContain('Only rounds with a public size.');
    expect([...card.querySelectorAll('li')].map((item) => item.textContent)).toEqual(['2025US$13.97B', '2026, to SeptemberUS$12.7B']);
  });

  it('puts the exchange beside both funds called HACK and writes the cost in the fund’s own money', async () => {
    const { container } = await openPart('funds');
    const hacks = [...container.querySelectorAll('li')].filter((item) => /^HACK/.test(item.textContent ?? ''));
    expect(hacks.map((item) => item.textContent)).toEqual([expect.stringMatching(/^HACKASX.*A\$6\.70/), expect.stringMatching(/^HACKUS.*US\$6\.00/)]);
  });

  it('shows initials and no photos', async () => {
    const { container } = await openAll('who-runs-them');
    // The list itself: on a laptop the ten parts beside it carry a small copy of two faces.
    const people = container.querySelector('section')!;
    expect(within(people).getByText('NA')).toBeTruthy();
    expect(people.querySelectorAll('img')).toHaveLength(0);
    expect(screen.getAllByText(/hief|Head of security/)).toHaveLength(12);
  });

  it("lists every company the app lists, and the longer idea keeps Lyra's own research", async () => {
    await openAll('companies');
    expect(screen.getByRole('heading', { level: 1, name: `All ${listed} companies` })).toBeTruthy();
    for (const { name } of getThemeCompanies('cybersecurity')) expect(screen.getByText(name)).toBeTruthy();
    cleanup();
    render(await ThemeIdeaPage({ params: Promise.resolve({ slug: 'cybersecurity' }) }));
    expect(screen.getByText('The idea')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/themes/cybersecurity');
  });

  it('gives every link to another site a new tab', async () => {
    const { container } = await openAll('what-could-go-wrong');
    const out = [...container.querySelectorAll('a[href^="http"]')];
    expect(out.length).toBeGreaterThan(8);
    expect(out.every((link) => link.getAttribute('target') === '_blank' && link.getAttribute('rel')?.includes('noopener'))).toBe(true);
    expect(getThemeFacts('cybersecurity')!.parts['what-could-go-wrong'].all!.label).toBe('Sites to follow');
  });
});

describe('what a phone can read without a hover', () => {
  it("writes every fund's whole name on the longer list, and never only on hover", async () => {
    const { container } = await openAll('funds');
    // Two of the six share the code HACK, so the code alone cannot tell them apart.
    for (const name of ['Betashares Global Cybersecurity', 'Amplify Cybersecurity', 'Global X Cybersecurity', 'First Trust Nasdaq Cybersecurity', 'iShares Cybersecurity and Tech', 'Themes Cybersecurity']) expect(screen.getByText(name)).toBeTruthy();
    expect(container.querySelector('[title]')).toBeNull();
  });

  it("says NCC Group's figure is its cyber business, beside the line that calls the rest whole companies", async () => {
    await openPart('where-the-money-is');
    expect(screen.getByText('Whole companies: Cisco is 13% security.').closest('p')!.textContent).toContain('NCC Group is its cyber business only.');
  });
});
