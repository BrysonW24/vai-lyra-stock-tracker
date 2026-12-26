// @vitest-environment jsdom
/** The positions are typed in by hand, and the tiles must count what is actually listed. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { InvestorRadar } from '@/components/investors/InvestorRadar';
import { getInvestors, type Investor } from '@/lib/world-radar';

afterEach(cleanup);

const manager = (id: string, moves: Investor['moves']): Investor => ({
  ...getInvestors()[0],
  id,
  name: `Manager ${id}`,
  themes: [],
  moves,
});

/** A manager whose 13F was read, for the quarter to 30 Sep 2026. */
const read = (id: string, moves: Investor['moves'], periodEnd = '2026-09-30'): Investor => ({ ...manager(id, moves), source: 'sec', periodEnd });

/** The one count line under the notices: "2 filings read · 1 new position · 1 small cap held". */
const counts = () => screen.getByTestId('filing-counts').textContent;
/** A manager is opened in a sheet: open it by name before reading its moves. */
const open = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(typeof name === 'string' ? name : name.source) }));
/** An opened manager shows its moves first: this turns to everything it holds. */
const topHoldings = () => fireEvent.click(screen.getByRole('radio', { name: 'Top holdings' }));
/** What a reader reads: the kit keeps a sentence's last words together with a non-breaking space. */
const wordsOf = (el: Element) => el.textContent!.replace(/\s+/g, ' ');

describe('InvestorRadar', () => {
  it('says the positions were entered by hand and the filings are delayed', () => {
    render(<InvestorRadar investors={getInvestors()} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(screen.getByRole('note').textContent).toMatch(/not a live feed.*entered by hand/i);
    expect(screen.getByText('Filings run up to 45 days late')).toBeTruthy();
  });

  it('counts new positions and small caps from the moves, and names shared symbols', () => {
    const investors = [
      read('a', [
        { symbol: 'AAA', name: 'Triple A', action: 'new' },
        { symbol: 'BBB', name: 'Triple B', action: 'hold' },
      ]),
      read('b', [{ symbol: 'AAA', name: 'Triple A', action: 'increase' }]),
    ];
    render(<InvestorRadar investors={investors} themesBySlug={{}} smallCapSymbols={['BBB']} />);
    expect(counts()).toBe('2 filings read · 1 new position · 1 small cap held');
    expect(screen.getByText('2 of 2')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Held by several' })).toBeTruthy();
    open('Manager a');
    topHoldings();
    expect(screen.getAllByText('Small cap')).toHaveLength(1);
  });

  it('says there is no overlap rather than leaving the section empty', () => {
    render(<InvestorRadar investors={[read('a', [{ symbol: 'AAA', name: 'A', action: 'new' }]), read('b', [{ symbol: 'BBB', name: 'B', action: 'new' }])]} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(screen.getByText('No overlap this quarter')).toBeTruthy();
    expect(screen.getByText(/in the top 15 of more than one tracked manager/)).toBeTruthy();
  });

  it.each(['exit', 'sold_options'] as const)('does not call a name shared when all but one of its managers sold it (%s)', (action) => {
    const investors = [read('a', [{ symbol: 'AAA', name: 'A', action: 'new' }]), read('b', [{ symbol: 'AAA', name: 'A', action }])];
    render(<InvestorRadar investors={investors} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(screen.getByText('No overlap this quarter')).toBeTruthy();
    expect(screen.queryByText(/^\d+ of \d+$/)).toBeNull();
  });
});

describe('InvestorRadar - read from the filing', () => {
  it('drops the typed-by-hand warning when every manager comes from the SEC filing, and shows options apart', () => {
    const sec: Investor = {
      ...manager('s', [{ symbol: '', name: 'Iren Limited', action: 'reduce', weightPct: 4.05 }]),
      source: 'sec',
      options: [{ symbol: 'BE', name: 'Bloom Energy', kind: 'call', pctOfSharesBook: 73.1 }],
    };
    render(<InvestorRadar investors={[sec]} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(screen.queryByRole('note')).toBeNull();
    open('Manager s');
    expect(screen.getByText(/read from the SEC filing/)).toBeTruthy();
    expect(screen.getByText(/Option lines - not counted in any weight/)).toBeTruthy();
    expect(screen.getByText(/BE calls over shares worth 73\.1% of the share book/)).toBeTruthy();
    expect(screen.getByText('Iren Limited')).toBeTruthy();
  });

  it('says what is still held when shares were sold but options kept, whole and on its own line', () => {
    const investors = [
      manager('c', [
        { symbol: 'BE', name: 'Bloom Energy', action: 'sold_options', optionsHeld: 'calls and puts', weightPct: 12.3 },
        { symbol: 'AMZN', name: 'Amazon', action: 'exit' },
      ]),
    ];
    render(<InvestorRadar investors={investors} themesBySlug={{}} smallCapSymbols={[]} />);
    open('Manager c');
    const row = (symbol: string) => screen.getByText(symbol).closest('li')!;
    expect(row('BE').textContent).toContain('Sold');
    const line = screen.getByText('Shares sold; calls and puts still held.');
    expect(row('BE').contains(line)).toBe(true);
    // Under the row's head, not squeezed beside the name, and never cut.
    expect(row('BE').firstElementChild!.contains(line)).toBe(false);
    expect(line.className).not.toMatch(/truncate|overflow-hidden|line-clamp/);
    expect(row('AMZN').textContent).toContain('Sold');
    expect(row('AMZN').textContent).not.toContain('still held');
  });
});

describe('InvestorRadar - a row opens the stock it names', () => {
  const both = [
    read('a', [{ symbol: 'AAA', name: 'Triple A', action: 'new', weightPct: 2 }, { symbol: 'BBB', name: 'Triple B', action: 'new', weightPct: 1 }]),
    read('b', [{ symbol: 'AAA', name: 'Triple A', action: 'increase' }, { symbol: 'BBB', name: 'Triple B', action: 'increase' }]),
  ];
  const links = (within_: HTMLElement) => within(within_).queryAllByRole('link').map((link) => link.getAttribute('href')).filter((href) => href?.startsWith('/tickers/'));

  it('in Held by several, for a name with a page and no other', () => {
    render(<InvestorRadar investors={both} themesBySlug={{}} smallCapSymbols={[]} opens={['AAA']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Held by several' }));
    const list = screen.getByRole('region', { name: 'Held by several managers' });
    expect(links(list)).toEqual(['/tickers/AAA']);
    expect(within(list).getByText('BBB').closest('a')).toBeNull();
  });

  it('in an opened manager, under Moves and under Top holdings', () => {
    render(<InvestorRadar investors={both} themesBySlug={{}} smallCapSymbols={[]} opens={['AAA']} />);
    open('Manager a');
    expect(links(screen.getByRole('dialog'))).toEqual(['/tickers/AAA']);
    topHoldings();
    expect(links(screen.getByRole('dialog'))).toEqual(['/tickers/AAA']);
  });
});

describe('InvestorRadar - a line that is not common shares', () => {
  it('says so beside the issuer ticker', () => {
    const inv: Investor = {
      ...manager('b', [{ symbol: 'BRKR', name: 'Bruker Corp', action: 'new', weightPct: 19.3, shareClass: 'a bond or note' }]),
      source: 'sec',
    };
    render(<InvestorRadar investors={[inv]} themesBySlug={{}} smallCapSymbols={[]} />);
    open(inv.name);
    expect(screen.getByTestId('share-class').textContent).toContain("BRKR is the issuer's ticker: this line is not common shares (OpenFIGI lists this CUSIP as a bond or note).");
  });

  it('shows nothing extra for an ordinary common-share line', () => {
    render(<InvestorRadar investors={[{ ...manager('c', [{ symbol: 'AAPL', name: 'Apple', action: 'new' }]), source: 'sec' }]} themesBySlug={{}} smallCapSymbols={[]} />);
    open('Manager c');
    expect(screen.queryByTestId('share-class')).toBeNull();
  });
});

describe('InvestorRadar - the filing link', () => {
  const sec = (extra: Partial<Investor>): Investor => ({ ...manager('l', []), source: 'sec', ...extra });

  it('makes "read from the SEC filing" a 44px link to the filing', () => {
    const url = 'https://www.sec.gov/Archives/edgar/data/1067983/000095012325011557/0000950123-25-011557-index.htm';
    render(<InvestorRadar investors={[sec({ filingUrl: url })]} themesBySlug={{}} smallCapSymbols={[]} />);
    open(/Manager l/);
    const link = screen.getByTestId('filing-link');
    expect(link.getAttribute('href')).toBe(url);
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.className).toContain('min-h-[44px]');
    expect(link.textContent).toContain('read from the SEC filing');
  });

  it('keeps the plain words, and no link, when the filing has no usable accession', () => {
    render(<InvestorRadar investors={[sec({})]} themesBySlug={{}} smallCapSymbols={[]} />);
    open(/Manager l/);
    expect(screen.queryByTestId('filing-link')).toBeNull();
    expect(screen.getByText(/read from the SEC filing/)).toBeTruthy();
  });
});

describe('InvestorRadar - page length', () => {
  it('opens on five managers and Show all brings the rest', () => {
    const investors = Array.from({ length: 8 }, (_, i) => manager(`m${i}`, []));
    render(<InvestorRadar investors={investors} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(screen.getByText('Manager m4')).toBeTruthy();
    expect(screen.queryByText('Manager m5')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 8' }));
    expect(screen.getByText('Manager m7')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
  });

  it('keeps the whole delay and not-shown caveat on the page', () => {
    render(<InvestorRadar investors={[manager('a', [])]} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(screen.getByText(/Research context, never copy-trading/)).toBeTruthy();
  });
});

describe('InvestorRadar - Held by several counts only filings read for the same quarter', () => {
  const shared = (id: string, periodEnd?: string) => read(id, [{ symbol: 'NVDA', name: 'Nvidia', action: 'increase' }], periodEnd);
  const rows = (investors: Investor[]) => render(<InvestorRadar investors={investors} themesBySlug={{}} smallCapSymbols={[]} />);

  it('counts N and M from filings read, names the quarter, and says how many filings were read', () => {
    const typed = manager('typed', [{ symbol: 'NVDA', name: 'Nvidia', action: 'hold' }]);
    rows([shared('a'), shared('b'), shared('c', '2026-06-30'), { ...typed, source: 'hand-typed', periodEnd: '2026-03-31' }]);
    expect(screen.getByText('Quarter to 30 Sep 2026')).toBeTruthy();
    expect(screen.getByText('2 of 2')).toBeTruthy();
    expect(screen.getByText('2 of 4 filings read.')).toBeTruthy();
    expect(screen.getByText('1 manager is on a different quarter and left out.')).toBeTruthy();
  });

  it('labels a hand-typed manager with when it was entered', () => {
    rows([{ ...manager('typed', []), source: 'hand-typed', periodEnd: '2026-03-31' }]);
    expect(screen.getByText(/Entered by hand, March 2026/)).toBeTruthy();
  });

  it('says no filing has been read when every manager is hand-typed', () => {
    rows([{ ...manager('typed', []), source: 'hand-typed' }]);
    expect(screen.getByText('No filings read yet')).toBeTruthy();
    expect(screen.queryByText('No overlap this quarter')).toBeNull();
  });

  it('is not "no overlap" when a filing listed no positions', () => {
    rows([shared('a'), read('b', [])]);
    expect(screen.getByText('Not enough positions read')).toBeTruthy();
    expect(screen.queryByText('No overlap this quarter')).toBeNull();
  });

  it('says it cannot compare when only one filing was read for the quarter', () => {
    rows([shared('a'), shared('b', '2026-06-30')]);
    expect(screen.getByText('Not enough filings to compare')).toBeTruthy();
  });

  it('counts a row\'s M from filings that listed positions, not every filing read', () => {
    rows([shared('a'), shared('b'), read('c', [])]);
    expect(screen.getByText('2 of 2')).toBeTruthy();
  });

  it('counts the tiles from official filings only, never from hand-typed entries', () => {
    const typed = { ...manager('typed', [{ symbol: 'ZZZ', name: 'Z', action: 'new' }]), source: 'hand-typed' as const };
    rows([read('a', [{ symbol: 'AAA', name: 'A', action: 'new' }]), typed]);
    expect(counts()).toBe('1 filing read · 1 new position · 0 small caps held');
  });
});

describe('InvestorRadar - an opened manager', () => {
  it('is a row that opens a sheet of moves, then of holdings, with no stat tiles on the page', () => {
    render(<InvestorRadar investors={[read('a', [{ symbol: 'AAA', name: 'Triple A', action: 'new', weightPct: 2.1 }, { symbol: 'BBB', name: 'Triple B', action: 'hold', weightPct: 1.5 }])]} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Filings read')).toBeNull();
    expect(screen.getByRole('button', { name: /Manager a/ }).textContent).toContain('1 move');
    open('Manager a');
    const sheet = within(screen.getByRole('dialog'));
    const row = (symbol: string) => sheet.getByText(symbol).closest('li')!.textContent;
    expect(row('AAA')).toContain('New2.1% of book');
    // Unchanged is not a move: it is under Top holdings, with its weight.
    expect(sheet.queryByText('BBB')).toBeNull();
    topHoldings();
    expect(row('AAA')).toContain('2.1%of book');
    expect(row('BBB')).toContain('1.5%of book');
    // The weights say what they are a share of.
    expect(wordsOf(screen.getByRole('dialog'))).toContain('Of book means of the US shares in this filing.');
  });
});

describe('InvestorRadar as explore-investors.html draws it', () => {
  const coatue = (moves: Investor['moves'], extra: Partial<Investor> = {}): Investor => ({
    ...read('coatue', moves), name: 'Philippe Laffont', firm: 'Coatue Management', style: 'Technology', strategy: 'Crossover technology fund.', filingType: '13F-HR', filingDate: '2026-11-14', ...extra,
  });
  const show = (investors: Investor[], props: Partial<Parameters<typeof InvestorRadar>[0]> = {}) => render(<InvestorRadar investors={investors} themesBySlug={{}} smallCapSymbols={[]} {...props} />);
  const row = (name: RegExp) => wordsOf(screen.getByRole('button', { name }));

  it('leads each row with the firm, then its style and person, and ends on its moves and quarter end', () => {
    show([coatue([{ symbol: 'NVDA', name: 'Nvidia', action: 'increase' }, { symbol: 'SHOP', name: 'Shopify', action: 'exit' }, { symbol: 'META', name: 'Meta', action: 'hold' }])]);
    expect(row(/Coatue/)).toBe('Coatue ManagementTechnology · Philippe Laffont2 movesto 30 Sep');
  });

  it('says how many are listed, never "0 moves", when there was no earlier filing to compare with', () => {
    show([coatue([{ symbol: 'NVDA', name: 'Nvidia', action: 'listed', weightPct: 4 }])]);
    expect(row(/Coatue/)).toContain('1 listed');
    open('Coatue');
    // Nothing to compare: it opens on what it holds, and Moves says why it is empty.
    expect(screen.getByText('NVDA')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Moves' }));
    expect(screen.getByText('Nothing to compare with yet')).toBeTruthy();
  });

  it('does not repeat the name of a firm called after its people', () => {
    show([coatue([], { name: 'Baillie Gifford', firm: 'Baillie Gifford & Co', style: 'Long-term growth' })]);
    expect(row(/Baillie/)).toMatch(/^Baillie Gifford & CoLong-term growth(?! · )/);
  });

  it('gives a change its size and direction, a new holding its weight, and a sale neither', () => {
    show([coatue([
      { symbol: 'NVDA', name: 'Nvidia Corp', action: 'increase', changePct: 18, weightPct: 9.2 },
      { symbol: 'CRWV', name: 'Coreweave', action: 'new', weightPct: 2.1 },
      { symbol: 'META', name: 'Meta', action: 'reduce', changePct: -9, weightPct: 5 },
      { symbol: 'SHOP', name: 'Shopify', action: 'exit', weightPct: 0 },
    ])], { companies: { NVDA: 'Nvidia' }, groups: { NVDA: 'Semiconductors' } });
    open('Coatue');
    const text = (symbol: string) => wordsOf(screen.getByText(symbol).closest('li')!);
    expect(text('NVDA')).toBe('NVDANvidia · SemiconductorsAdded+18%');
    expect(text('CRWV')).toBe('CRWVCoreweaveNew2.1% of book');
    expect(text('META')).toBe('METAMetaTrimmed-9%');
    expect(text('SHOP')).toBe('SHOPShopifySold');
    // What was sold is not a holding.
    topHoldings();
    expect(screen.queryByText('SHOP')).toBeNull();
  });

  it('opens on the firm, with when it filed and what the filing leaves out', () => {
    show([coatue([{ symbol: 'NVDA', name: 'Nvidia', action: 'new' }])]);
    open('Coatue');
    const sheet = screen.getByRole('dialog', { name: 'Coatue Management' });
    expect(wordsOf(sheet)).toContain('Philippe Laffont · Technology · filed 14 Nov for 30 Sep');
    expect(wordsOf(sheet)).toContain('It leaves out short positions, cash, most bonds and most non-US shares.');
    expect(wordsOf(sheet)).toContain('SEC 13F-HR, filed 14 Nov');
  });

  it('writes the year on a filing from another year', () => {
    show([coatue([]), read('b', []), { ...read('c', [], '2025-09-30'), firm: 'Old Fund' }]);
    expect(row(/Coatue/)).toMatch(/to 30 Sep$/);
    expect(row(/Old Fund/)).toMatch(/to 30 Sep 2025$/);
  });

  it('counts only who still holds a name, and a sale is never hidden behind the buys', () => {
    const holds = (id: string, moves: [string, Investor['moves'][number]['action']][]) => read(id, moves.map(([symbol, action]) => ({ symbol, name: `${symbol} Corp`, action })));
    show([holds('a', [['NVDA', 'increase'], ['META', 'increase']]), holds('b', [['NVDA', 'increase'], ['META', 'increase']]), holds('c', [['NVDA', 'reduce'], ['META', 'exit']])]);
    const list = screen.getByRole('region', { name: 'Held by several managers', hidden: true });
    const text = (symbol: string) => wordsOf(within(list).getByText(symbol).closest('li')!);
    expect(text('NVDA')).toMatch(/3 of 32 added$/);
    expect(text('META')).toMatch(/2 of 31 sold$/);
    expect(wordsOf(list)).toMatch(/Counts each manager's 15 largest holdings only, for the quarter to \d+ \w+ \d{4}\./);
  });

  it('names the source at the foot: the filings, or that the list is typed by hand', () => {
    show([coatue([])]);
    expect(document.body.textContent).toContain('SEC 13F filings, newest filed 14 Nov');
    cleanup();
    show([{ ...coatue([]), source: 'hand-typed' }], { filingsConnected: false });
    expect(document.body.textContent).toContain('Typed by hand from 13F filings');
    expect(document.body.textContent).not.toContain('SEC 13F filings');
  });
});

describe('InvestorRadar - the frame explore-investors.html draws', () => {
  const two = () => [
    read('a', [{ symbol: 'AAA', name: 'Triple A', action: 'new' }]),
    read('b', [{ symbol: 'AAA', name: 'Triple A', action: 'increase' }]),
  ];
  /** The view a reader sees: the other one stays in the page, hidden. */
  const shownPanel = () => [...document.querySelectorAll('div[hidden]')].length;

  it('switches Managers and Held by several with chips, the chosen one pressed', () => {
    render(<InvestorRadar investors={two()} themesBySlug={{}} smallCapSymbols={[]} />);
    const chips = screen.getByRole('group', { name: 'View filings' });
    expect(within(chips).getByRole('button', { name: 'Managers' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('region', { name: 'Managers' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Held by several managers' })).toBeNull();
    fireEvent.click(within(chips).getByRole('button', { name: 'Held by several' }));
    expect(within(chips).getByRole('button', { name: 'Held by several' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('region', { name: 'Held by several managers' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Managers' })).toBeNull();
    expect(shownPanel()).toBe(1);
  });

  it('ends on the source and How it works, in the screen\'s own words', () => {
    render(<InvestorRadar investors={two()} themesBySlug={{}} smallCapSymbols={[]} />);
    const link = screen.getAllByRole('link', { name: 'How it works' }).at(-1)!;
    expect(wordsOf(link.closest('p')!)).toBe('SEC 13F filings, newest filed 15 May · How it works');
    expect(document.body.textContent).not.toMatch(/Research,\s+not\s+advice/);
  });
});
