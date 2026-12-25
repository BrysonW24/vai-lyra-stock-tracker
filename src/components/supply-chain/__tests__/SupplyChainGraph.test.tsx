// @vitest-environment jsdom
/** The chain shown must belong to the theme picked, and each link opens to its companies and what would break it. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

import { SupplyChainGraph, SupplyChainLink } from '@/components/supply-chain/SupplyChainGraph';
import { SupplyChainReading } from '@/components/supply-chain/SupplyChainReading';
import { asSentence, chainOf, companiesAt } from '@/components/supply-chain/chain';
import { tierWord } from '@/lib/chain-tier';
import { plainThemeName, themeChipLabel } from '@/lib/small-caps-view';
import { getNodesForTheme, getTheme, getThemeCompanies, getThemes, type ThemeCompany } from '@/lib/world-radar';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

const [first, second] = getThemes();
const sub = () => screen.getByRole('heading', { level: 1 }).nextElementSibling?.textContent;

describe('a theme\'s chain, as explore-supply-chain.html draws it', () => {
  it('heads the screen with the theme, says the research is written, and puts the tightest link in its card', () => {
    render(<SupplyChainGraph />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Who supplies whom');
    expect(sub()).toBe(plainThemeName(first.name));
    expect(screen.getByText('Written research.')).toBeTruthy();
    expect(screen.getByText('Written June 2026.')).toBeTruthy();
    const tightest = chainOf(first.slug).find((link) => link.tightest)!;
    expect(screen.getByText('Tightest link')).toBeTruthy();
    expect(screen.getByText(`${tightest.node.name} · out of 100`)).toBeTruthy();
  });

  it('leads with the tightest link, then says it is written research, then offers the themes', () => {
    const { container } = render(<SupplyChainGraph />);
    const after = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const figure = screen.getByText('Tightest link');
    const notice = screen.getByText('Written research.');
    const themes = container.querySelector('[aria-label="Choose a theme"]')!;
    expect(after(figure, notice)).toBe(true);
    expect(after(notice, themes)).toBe(true);
    expect(after(themes, screen.getByRole('region', { name: 'Links in this chain' }))).toBe(true);
  });

  it('draws a bar per link from demand down, the tightest in amber, each row opening its link', () => {
    const { container } = render(<SupplyChainGraph initialSlug={first.slug} />);
    const nodes = getNodesForTheme(first.slug);
    const rows = within(screen.getByRole('region', { name: 'Links in this chain' })).getAllByRole('link');
    expect(rows).toHaveLength(nodes.length);
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(nodes.map((node) => `/supply-chain/${node.id}`));
    expect(rows[0].textContent).toContain('Tier 1');
    expect(container.querySelectorAll('.bg-accent')).toHaveLength(1);
    const hot = chainOf(first.slug).find((link) => link.tightest)!;
    expect(container.querySelector('.bg-accent')!.closest('a')!.getAttribute('href')).toBe(`/supply-chain/${hot.node.id}`);
  });

  it('keeps every theme as a chip, and a chip swaps the whole chain and moves the address with it', () => {
    render(<SupplyChainGraph initialSlug={first.slug} />);
    const chips = within(screen.getByRole('group', { name: 'Choose a theme' })).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(getThemes().map((t) => themeChipLabel(t.slug, t.name)));
    fireEvent.click(screen.getByRole('button', { name: themeChipLabel(second.slug, second.name) }));
    expect(sub()).toBe(plainThemeName(second.name));
    const rows = within(screen.getByRole('region', { name: 'Links in this chain' })).getAllByRole('link');
    expect(rows).toHaveLength(getNodesForTheme(second.slug).length);
    expect(window.location.search).toBe(`?theme=${second.slug}`);
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe(`/supply-chain/how-to-read?theme=${second.slug}`);
  });

  it('lists every link of a tier that holds several, under the same tier words', () => {
    const crowded = getThemes().find((t) => {
      const layers = getNodesForTheme(t.slug).map((node) => node.layer);
      return new Set(layers).size < layers.length;
    });
    expect(crowded).toBeTruthy();
    const chain = chainOf(crowded!.slug);
    expect(chain).toHaveLength(getNodesForTheme(crowded!.slug).length);
    const words = chain.map((link) => link.tier);
    expect(new Set(words).size).toBeLessThan(words.length);
  });

  it('counts every tier from the end nearest demand, Tier 1 first, and calls none of them Demand', () => {
    // Most chains' first layer is not demand itself: Foundries, Rare earth producers, Launch providers.
    expect([0, 1, 5].map(tierWord)).toEqual(['Tier 1', 'Tier 2', 'Tier 6']);
  });

  it('marks every link tied at the top: each bar amber, both named on the card, and each opened link says it is tied', () => {
    const tied = chainOf('defence-drones').filter((link) => link.tightest);
    expect(tied.map((link) => link.node.name).sort()).toEqual(['Defence critical materials', 'Munitions and solid rocket motors']);
    expect(tied.every((link) => link.tied && link.node.bottleneck === 85)).toBe(true);
    const chain = render(<SupplyChainGraph initialSlug="defence-drones" />);
    expect(chain.container.querySelectorAll('.bg-accent')).toHaveLength(2);
    expect(screen.getByText('Tightest links')).toBeTruthy();
    expect(screen.getByText(`Tied: ${tied[0].node.name}, ${tied[1].node.name} · out of 100`)).toBeTruthy();
    chain.unmount();
    for (const link of tied) {
      const opened = render(<SupplyChainLink id={link.node.id} />);
      expect(screen.getByText('Out of 100 · tied tightest in this chain')).toBeTruthy();
      opened.unmount();
    }
    // A chain with one tightest link still names it alone.
    expect(chainOf('agi-infrastructure').filter((link) => link.tightest).map((link) => link.tied)).toEqual([false]);
  });
});

describe('a link opened as its own screen', () => {
  const id = 'agi-transformers-switchgear';
  const link = chainOf('agi-infrastructure').find((each) => each.node.id === id)!;
  const theme = getTheme('agi-infrastructure')!;

  it('names the link, its theme and tier, and how tight it is', () => {
    render(<SupplyChainLink id={id} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(link.node.name);
    expect(sub()).toBe(`${plainThemeName(theme.name)} · ${link.tier}`);
    expect(screen.getByText('Tightness')).toBeTruthy();
    expect(screen.getByText(link.tightest ? 'Out of 100 · the tightest link in this chain' : 'Out of 100')).toBeTruthy();
  });

  it('lists the companies at the link with how each is exposed, each opening its stock', () => {
    render(<SupplyChainLink id={id} />);
    const companies = companiesAt(id, theme.slug);
    expect(companies.length).toBeGreaterThan(0);
    const list = screen.getByRole('region', { name: 'Companies at this link' });
    expect(within(list).getAllByRole('link').map((row) => row.getAttribute('href'))).toEqual(companies.map((c) => `/tickers/${c.symbol}`));
    expect(within(list).getAllByText(/ · (Direct|Supplier|Second-order)$/)).toHaveLength(companies.length);
  });

  it('lists every company the research puts at a link, from any theme, each once', () => {
    let gained = 0;
    for (const node of getThemes().flatMap((t) => getNodesForTheme(t.slug))) {
      const listed = companiesAt(node.id, node.theme).map((c) => c.symbol);
      expect(new Set(listed).size).toBe(listed.length);
      expect(new Set(listed)).toEqual(new Set(getThemeCompanies().filter((c) => c.nodes.includes(node.id)).map((c) => c.symbol)));
      const own = getThemeCompanies(node.theme).filter((c) => c.nodes.includes(node.id));
      if (own.length === 0 && listed.length > 0) gained += 1;
    }
    // Links whose own theme files no company there, and that now show the companies other themes file there.
    expect(gained).toBeGreaterThan(0);
  });

  it('shows TSMC at Foundries and NVIDIA at Chip designers, each marked for the theme its record is under', () => {
    expect(companiesAt('semi-foundries', 'semiconductors').map((c) => c.symbol)).toContain('TSM');
    expect(companiesAt('semi-designers', 'semiconductors').map((c) => c.symbol)).toContain('NVDA');
    render(<SupplyChainLink id="semi-foundries" />);
    const tsmc = getThemeCompanies().find((c) => c.symbol === 'TSM')!;
    const home = getTheme(tsmc.theme)!;
    expect(home.slug).not.toBe('semiconductors');
    const word = { direct: 'Direct', supplier: 'Supplier', 'second-order': 'Second-order' }[tsmc.exposure];
    const list = screen.getByRole('region', { name: 'Companies at this link' });
    expect(within(list).getByText(`${tsmc.name} · ${word} in ${plainThemeName(home.name)}`)).toBeTruthy();
  });

  it('keeps one row per company, its record under the link\'s own theme first', () => {
    const base = getThemeCompanies()[0];
    const record = (symbol: string, theme: string, exposure: ThemeCompany['exposure']): ThemeCompany => ({ ...base, symbol, name: symbol, theme, nodes: ['x'], exposure });
    const at = companiesAt('x', 'b', [record('AAA', 'a', 'direct'), record('BBB', 'b', 'supplier'), record('AAA', 'b', 'second-order'), record('CCC', 'a', 'direct')]);
    expect(at.map((c) => [c.symbol, c.theme, c.exposure])).toEqual([
      ['BBB', 'b', 'supplier'],
      ['AAA', 'b', 'second-order'],
      ['CCC', 'a', 'direct'],
    ]);
  });

  it('says what would break it: the chain\'s falsifier first, then the link\'s own risks as sentences', () => {
    render(<SupplyChainLink id={id} />);
    expect(screen.getByRole('heading', { name: 'What would break this' })).toBeTruthy();
    expect(screen.getByText(theme.falsifier)).toBeTruthy();
    for (const risk of link.node.risks) expect(screen.getByText(asSentence(risk))).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe(`/supply-chain/how-to-read?theme=${theme.slug}`);
  });

  it('draws nothing for a link no chain has', () => {
    const { container } = render(<SupplyChainLink id="no-such-link" />);
    expect(container.textContent).toBe('');
  });

  it('gives the tab the link\'s name, and a page no chain has is not found', async () => {
    const page = await import('@/app/supply-chain/[link]/page');
    expect(await page.generateMetadata({ params: Promise.resolve({ link: id }) })).toEqual({ title: link.node.name });
    expect(await page.generateMetadata({ params: Promise.resolve({ link: 'no-such-link' }) })).toEqual({ title: 'Supply chain link' });
    expect(page.generateStaticParams()).toContainEqual({ link: id });
    await expect(page.default({ params: Promise.resolve({ link: 'no-such-link' }) })).rejects.toThrow('NEXT_NOT_FOUND');
    render(<>{await page.default({ params: Promise.resolve({ link: id }) })}</>);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([link.node.name]);
  });
});

describe('How it works for the chain', () => {
  it('says what the words mean and gives the theme\'s thesis, with the theme one tap away', () => {
    render(<SupplyChainReading theme={first} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('How to read the chain');
    expect(screen.getByText('Each chain runs from demand down to the bottleneck.')).toBeTruthy();
    expect(screen.getByText('Supplier: it supplies the direct players, one step removed.')).toBeTruthy();
    expect(screen.getByText(first.thesis)).toBeTruthy();
    expect(screen.getByRole('link', { name: `Open ${plainThemeName(first.name)}` }).getAttribute('href')).toBe(`/themes/${first.slug}`);
  });

  it('opens on the theme the chain was on, and its one heading is the tab\'s title', async () => {
    const page = await import('@/app/supply-chain/how-to-read/page');
    render(<>{await page.default({ searchParams: Promise.resolve({ theme: second.slug }) })}</>);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([page.metadata.title]);
    expect(screen.getByText(second.thesis)).toBeTruthy();
  });
});

it('draws valid HTML: no list item inside a list item, and React reports no nesting problem', () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { container } = render(
    <>
      <SupplyChainGraph initialSlug={first.slug} />
      <SupplyChainLink id="agi-transformers-switchgear" />
    </>,
  );
  expect(container.querySelectorAll('li li')).toHaveLength(0);
  expect(container.querySelectorAll('p div, p ul, p section, p h2')).toHaveLength(0);
  const nesting = errors.mock.calls.filter((call) => /cannot be a descendant|cannot contain|validateDOMNesting|hydrat/i.test(String(call[0])));
  errors.mockRestore();
  expect(nesting).toEqual([]);
});
