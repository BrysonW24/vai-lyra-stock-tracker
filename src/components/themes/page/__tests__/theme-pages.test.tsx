// @vitest-environment jsdom
/** The ten-part theme page: every tile opens its part, every row that goes nowhere is not a link, and nothing live is made up. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getThemeFacts, PARTS, themesWithFacts } from '@/lib/theme-facts';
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
const openPart = async (part: string, slug?: string) => render(await PartPage(params(part, slug)));
const openAll = async (part: string, slug?: string) => render(await AllPage(params(part, slug)));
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

  it('leaves a theme with no facts file on its own page', async () => {
    render(await ThemeDetailPage({ params: Promise.resolve({ slug: 'fusion-energy' }) }));
    expect(screen.getByText('The idea')).toBeTruthy();
    await expect(PartPage(params('funds', 'fusion-energy'))).rejects.toBeInstanceOf(NotAPage);
    await expect(ThemeIdeaPage({ params: Promise.resolve({ slug: 'fusion-energy' }) })).rejects.toBeInstanceOf(NotAPage);
  });
});

describe('one part opened', () => {
  it('builds a page for each part and each longer list, and no other address', async () => {
    expect(generateStaticParams()).toHaveLength(10 * themesWithFacts().length);
    const longer = (slug: string) => allParams().filter((made) => made.slug === slug).map(({ part }) => part);
    expect(longer('cybersecurity')).toEqual(['companies', 'who-runs-them', 'funds', 'money-going-in', 'what-could-go-wrong']);
    expect(longer('quantum-computing')).toEqual(['where-it-could-go', 'where-the-money-is', 'companies', 'who-runs-them', 'money-going-in', 'what-could-go-wrong']);
    await expect(PartPage(params('made-up'))).rejects.toBeInstanceOf(NotAPage);
    await expect(AllPage(params('market-now'))).rejects.toBeInstanceOf(NotAPage);
    expect(await generateMetadata(params('funds'))).toEqual({ title: 'Funds: Cybersecurity' });
  });

  it.each(themesWithFacts().flatMap((slug) => PARTS.map(({ id, name }, at) => [slug, id, name, at] as const)))('%s, %s says where it is, where its facts came from, and what is next', async (slug, id, name, at) => {
    const { container } = await openPart(id, slug);
    expect(screen.getByRole('heading', { level: 1, name })).toBeTruthy();
    expect(screen.getByText(`${at + 1} of 10`)).toBeTruthy();
    const from = container.querySelector('details')!;
    expect(from.querySelector('summary')!.textContent).toContain('checked 25 Dec 2026');
    expect(within(from).getAllByRole('link', { hidden: true }).length).toBeGreaterThan(0);
    const next = PARTS[at + 1];
    expect(screen.queryByRole('link', { name: /^Next: / })?.getAttribute('href') ?? null).toBe(next ? `/themes/${slug}/${next.id}` : null);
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

describe('quantum, on the same page', () => {
  const slug = 'quantum-computing';
  it("counts the app's own companies, not the ones only named in the facts", async () => {
    render(await ThemeDetailPage({ params: Promise.resolve({ slug }) }));
    expect(screen.getByText(`${getThemeCompanies(slug).length} companies · 4 funds`)).toBeTruthy();
  });

  it('keeps "Not stated" and "Not read" apart, and gives no company a score', async () => {
    const { container } = await openPart('companies', slug);
    const row = (name: string) => [...container.querySelectorAll('li')].find((item) => item.textContent?.includes(name))!.textContent;
    expect(row('Pasqal')).toContain('Accounts: Not read');
    expect(row('Pasqal')).not.toContain('Not stated');
    expect(row('Alphabet')).toContain('Not stated');
    cleanup();
    const all = (await openAll('companies', slug)).container;
    expect(all.querySelector('section')!.querySelectorAll('li')).toHaveLength(getThemeCompanies(slug).length);
    expect(screen.getByText(/LIN · The cooling plant/)).toBeTruthy();
    expect(all.querySelectorAll('section')[1]!.textContent).not.toMatch(/score|undefined|null/i);
  });

  it('writes a figure nobody gives as words, with no bar', async () => {
    const { container } = await openAll('where-the-money-is', slug);
    const row = [...container.querySelectorAll('li')].find((item) => /^IonQ/.test(item.textContent ?? ''))!;
    expect(row.textContent).toBe('IonQNot stated');
    expect(row.querySelector('[style]')).toBeNull();
  });

  it('says each fund is mostly quantum or not, in place of its top five, with its whole name as there is no longer list', async () => {
    const { container } = await openPart('funds', slug);
    const cards = [...container.querySelectorAll('li')].map((item) => item.textContent).filter((words) => /Mainly quantum/.test(words ?? ''));
    expect(cards).toEqual([
      'QNTMASXVanEck QuantumCostA$6.50SizeA$5.4MHolds63Mainly quantum17%', 'QTUMUSDefiance QuantumCostUS$4.00SizeUS$4.6BHolds91Mainly quantum12%',
      'QTUPUSDefiance Pure QuantumCostUS$7.70SizeUS$28.4MHolds9Mainly quantum95%', 'QCUSRoundhill Quantum ComputingCostUS$6.50SizeUS$1.1MHolds21Mainly quantum70%',
    ]);
  });

  it('marks each date as it turned out, and money not yet paid as what it is', async () => {
    await openAll('where-it-could-go', slug);
    expect(screen.getAllByText('Missed')).toHaveLength(2);
    expect(screen.getAllByText('Met')).toHaveLength(1);
    cleanup();
    await openPart('money-going-in', slug);
    for (const stage of ['Part set', 'Announced', 'A pledge', 'Not law yet']) expect(screen.getByText(stage)).toBeTruthy();
  });
});

describe('semiconductors, on the same page', () => {
  const slug = 'semiconductors';
  it("counts the app's own companies and says why each is there", async () => {
    render(await ThemeDetailPage({ params: Promise.resolve({ slug }) }));
    expect(screen.getByText(`${getThemeCompanies(slug).length} companies · 12 funds`)).toBeTruthy();
    cleanup();
    await openAll('companies', slug);
    expect(screen.getByText(/ONTO · Machines that check chips/)).toBeTruthy();
  });

  it('names the best company on a line, never an earlier year, and reads the rest out', async () => {
    const { container } = await openPart('where-the-money-is', slug);
    const line = (name: string) => [...container.querySelectorAll('li')].find((item) => item.textContent?.startsWith(name))!;
    expect(line('Memory').textContent).toBe('MemoryMicron $75SK hynix $49, Samsung $19, SK hynix in 2023 \u2212$24');
    expect(line('Materials').textContent).toContain('SUMCO less than $1');
    expect(line('Making for others').querySelectorAll('[data-dot="lost"]')).toHaveLength(1);
  });

  it('writes a company count nobody gives as "Not stated"', async () => {
    const { container } = await openAll('funds', slug);
    const cards = [...container.querySelectorAll('li')].map((item) => item.textContent ?? '');
    expect(cards.find((words) => words.startsWith('SHOC'))).toContain('CompaniesNot stated');
    expect(cards.find((words) => words.startsWith('SEMI'))).toBe('SEMIASXGlobal X SemiconductorCostA$4.50Companies30Top 5, 24 Dec52%');
  });

  it('reads out the unfinished year as unfinished, and every guess for 2030', async () => {
    await openPart('market-now', slug);
    expect(screen.getByRole('img', { name: /2023: 526\.9B, down\..*2026, ten months: 1\.4T\./ })).toBeTruthy();
    cleanup();
    await openPart('where-it-could-go', slug);
    expect(screen.getByRole('img', { name: /Guesses for 2030: PwC 2\.7T, McKinsey 2\.3T, McKinsey, Jan 1\.6T, PwC, last year 1T\. No line after 2030\./ })).toBeTruthy();
  });
});

describe('robotics, on the same page', () => {
  const slug = 'robotics-automation';
  it("counts the app's own companies, and says nothing of robots where the company does not", async () => {
    render(await ThemeDetailPage({ params: Promise.resolve({ slug }) }));
    expect(screen.getByText(`${getThemeCompanies(slug).length} companies · 11 funds`)).toBeTruthy();
    cleanup();
    await openAll('companies', slug);
    expect(screen.getByText('RRX · Motors and controls for automated factories')).toBeTruthy();
  });

  it('puts every loss at one end, names no best where all lose, and still reads each out', async () => {
    const { container } = await openPart('where-the-money-is', slug);
    const line = (name: string) => [...container.querySelectorAll('li')].find((item) => item.textContent?.startsWith(name))!;
    expect(line('Robot cars').textContent).toBe('Robot carsLoses moneyPony AI \u2212$290, Aurora lost US$901M on sales of US$3M');
    expect(line('Factory arms').textContent).toBe('Factory armsFanuc $21ABB Robotics $13, Yaskawa $8, KUKA $1.50, Teradyne Robotics \u2212$32, Doosan Robotics \u2212$180');
    const lost = [...container.querySelectorAll<HTMLElement>('[data-dot="lost"]')];
    expect(lost).toHaveLength(5);
    expect(new Set(lost.map(({ style }) => style.left))).toEqual(new Set(['0%']));
    expect([...container.querySelectorAll<HTMLElement>('[data-dot="kept"]')].every(({ style }) => parseFloat(style.left) >= 12 && parseFloat(style.left) <= 100)).toBe(true);
  });

  it('reads out the few sold today beside the guesses, with no forecast nobody made', async () => {
    await openPart('where-it-could-go', slug);
    expect(screen.getByRole('img', { name: 'Sold 7k in 2025. Guesses for 2035: Roland Berger 30M, Two firms 10M, Goldman Sachs 6.5M, Interact 0.7M. No line after 2035.' })).toBeTruthy();
    expect(screen.queryByText('Sold, then forecast')).toBeNull();
  });

  it('writes each deal with its month, and two in one month one under the other', async () => {
    const { container } = await openPart('money-going-in', slug);
    const deal = (name: string) => [...container.querySelectorAll('li')].find((item) => item.textContent?.includes(name))!;
    expect(deal('SoftBank for ABB').textContent).toBe('$5.4B SoftBank for ABB robots, not finished, Oct 2025');
    const middle = (name: string) => parseFloat((deal(name).firstElementChild as HTMLElement).style.top);
    expect(middle('Wayve')).toBeGreaterThan(middle('Waymo'));
  });

  it('says Tesla was not read, and never that it has no chief', async () => {
    await openAll('who-runs-them', slug);
    expect(screen.getByText('Tesla: not read.')).toBeTruthy();
  });
});

describe('what quantum says it does not know', () => {
  const slug = 'quantum-computing';
  it('denies no company a score, as Lyra scores some that are not on its quantum list', async () => {
    scan = { signals: [{ symbol: 'NVDA', score: 60 }, { symbol: 'MSFT', score: 55 }] };
    for (const open of [openPart, openAll]) {
      const { container } = await open('companies', slug);
      expect(container.textContent).not.toMatch(/score/i);
      cleanup();
    }
    const { container } = await openAll('companies', slug);
    expect(container.textContent).toContain("Only the first group is on Lyra's quantum list today.");
    // The rows the old words were wrong about: they open a stock page.
    expect([...container.querySelectorAll('a[href^="/tickers/"]')].map((link) => link.getAttribute('href'))).toEqual(expect.arrayContaining(['/tickers/NVDA', '/tickers/MSFT']));
  });

  it('names all six that joined a stock market in 2026, and gives no amount that is not confirmed', async () => {
    await openPart('companies', slug);
    expect(screen.getByText('Six of the ten mainly in quantum listed in 2026')).toBeTruthy();
    cleanup();
    const { container } = await openPart('money-going-in', slug);
    const section = [...container.querySelectorAll('section')].find((item) => item.querySelector('h2')?.textContent === 'Joined a stock market in 2026')!;
    const rows = [...section.querySelectorAll('li')].map((item) => item.textContent!);
    expect(rows).toHaveLength(6);
    for (const name of ['Infleqtion', 'Horizon Quantum']) {
      const row = rows.find((words) => words.includes(name))!;
      expect(row).toContain('Amount not confirmed');
      expect(row).not.toMatch(/\$/);
    }
  });

  it('says the day the funds hold what they hold, and that one size is older', async () => {
    const { container } = await openPart('funds', slug);
    const [day] = new Set(getThemeFacts(slug)!.parts.funds.blocks.flatMap((block) => (block.kind === 'funds' ? block.funds.map(({ holdingsOn }) => holdingsOn) : [])));
    expect(container.textContent).toContain(`What each fund holds is at ${day} 2026.`);
    expect(container.textContent).toContain("QNTM's size is from November 2026.");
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
