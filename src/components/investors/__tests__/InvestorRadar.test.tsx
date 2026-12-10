// @vitest-environment jsdom
/** The positions are typed in by hand, and the tiles must count what is actually listed. */
import { cleanup, render, screen } from '@testing-library/react';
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

const tile = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe('InvestorRadar', () => {
  it('says the positions were entered by hand and the filings are delayed', () => {
    render(<InvestorRadar investors={getInvestors()} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(screen.getByRole('note').textContent).toMatch(/not a live feed.*entered by hand/i);
    expect(screen.getByText('Delayed filing data')).toBeTruthy();
  });

  it('counts new positions and small caps from the moves, and names shared symbols', () => {
    const investors = [
      manager('a', [
        { symbol: 'AAA', name: 'Triple A', action: 'new' },
        { symbol: 'BBB', name: 'Triple B', action: 'hold' },
      ]),
      manager('b', [{ symbol: 'AAA', name: 'Triple A', action: 'exit' }]),
    ];
    render(<InvestorRadar investors={investors} themesBySlug={{}} smallCapSymbols={['BBB']} />);
    expect(tile('Managers tracked')).toBe('2');
    expect(tile('New positions')).toBe('1');
    expect(tile('Small caps held')).toBe('1');
    expect(screen.getByText('AAA x2')).toBeTruthy();
    expect(screen.getAllByText('SMALL CAP')).toHaveLength(1);
  });

  it('says there is no overlap rather than leaving the section empty', () => {
    render(<InvestorRadar investors={[manager('a', [])]} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(screen.getByText(/No symbol overlap/)).toBeTruthy();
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
    expect(screen.getByText(/read from the SEC filing/)).toBeTruthy();
    expect(screen.getByText(/Option lines - not counted in any weight/)).toBeTruthy();
    expect(screen.getByText(/BE calls: underlying worth 73\.1%/)).toBeTruthy();
    expect(screen.getByText('Iren Limited')).toBeTruthy();
  });

  it('links an SEC-read manager to its own filing and notes a skipped quarter', () => {
    const sec = { ...manager('s', []), source: 'sec' as const, filingUrl: 'https://www.sec.gov/Archives/edgar/data/1/000000000026000001/', comparedWithPeriod: '2026-03-31' };
    const hand = { ...manager('h', []), source: 'hand-typed' as const };
    render(<InvestorRadar investors={[sec, hand]} themesBySlug={{}} smallCapSymbols={[]} />);
    const links = [...document.querySelectorAll('a[data-source-link="link"]')];
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://www.sec.gov/Archives/edgar/data/1/000000000026000001/');
    expect(screen.getByText(/A quarter is missing from our records/)).toBeTruthy();
  });
});
