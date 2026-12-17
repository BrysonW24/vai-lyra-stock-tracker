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
      read('b', [{ symbol: 'AAA', name: 'Triple A', action: 'exit' }]),
    ];
    render(<InvestorRadar investors={investors} themesBySlug={{}} smallCapSymbols={['BBB']} />);
    expect(counts()).toBe('2 filings read · 1 new position · 1 small cap held');
    expect(screen.getByText('2 of 2')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Held by several' })).toBeTruthy();
    open('Manager a');
    expect(screen.getAllByText('SMALL CAP')).toHaveLength(1);
  });

  it('says there is no overlap rather than leaving the section empty', () => {
    render(<InvestorRadar investors={[read('a', [{ symbol: 'AAA', name: 'A', action: 'new' }]), read('b', [{ symbol: 'BBB', name: 'B', action: 'new' }])]} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(screen.getByText('No overlap this quarter')).toBeTruthy();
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

  it('puts the long sold-to-options chip on its own line on a phone, whole and untruncated', () => {
    const investors = [
      manager('c', [
        { symbol: 'BE', name: 'Bloom Energy', action: 'sold_options', optionsHeld: 'calls and puts', weightPct: 12.3 },
        { symbol: 'AMZN', name: 'Amazon', action: 'exit' },
      ]),
    ];
    render(<InvestorRadar investors={investors} themesBySlug={{}} smallCapSymbols={[]} />);
    open('Manager c');
    const chips = screen.getAllByTestId('move-chip');
    const long = chips.find((c) => /SHARES SOLD/.test(c.textContent ?? ''));
    expect(long?.textContent).toBe('SHARES SOLD; CALLS AND PUTS STILL HELD');
    expect(long?.className).toMatch(/\bw-full\b/);
    expect(long?.className).not.toMatch(/truncate|overflow-hidden|(^|\s)shrink-0/);
    expect(long?.parentElement?.className).toMatch(/\bflex-wrap\b/);
    const short = chips.find((c) => c.textContent && !/SHARES SOLD/.test(c.textContent));
    expect(short?.className).toMatch(/(^|\s)shrink-0/);
    expect(short?.className).not.toMatch(/\bw-full\b/);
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
    open(/Manager/);
    const link = screen.getByTestId('filing-link');
    expect(link.getAttribute('href')).toBe(url);
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.className).toContain('min-h-[44px]');
    expect(link.textContent).toContain('read from the SEC filing');
  });

  it('keeps the plain words, and no link, when the filing has no usable accession', () => {
    render(<InvestorRadar investors={[sec({})]} themesBySlug={{}} smallCapSymbols={[]} />);
    open(/Manager/);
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
  it('is a row that opens a sheet of moves, with no stat tiles on the page', () => {
    render(<InvestorRadar investors={[read('a', [{ symbol: 'AAA', name: 'Triple A', action: 'new', weightPct: 2.1 }, { symbol: 'BBB', name: 'Triple B', action: 'hold', weightPct: 1.5 }])]} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Filings read')).toBeNull();
    expect(screen.getByRole('button', { name: /Manager a/ }).textContent).toContain('2 positions listed');
    open('Manager a');
    const sheet = within(screen.getByRole('dialog'));
    expect(sheet.getByText('Positions listed')).toBeTruthy();
    expect(sheet.getByText('AAA')).toBeTruthy();
    expect(sheet.getByText('2.1% of shares reported')).toBeTruthy();
    expect(sheet.getByText('NEW')).toBeTruthy();
    expect(sheet.getByText('HELD')).toBeTruthy();
  });
});
