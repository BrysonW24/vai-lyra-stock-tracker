// @vitest-environment jsdom
/** The finding that leads Well-known investors: the name the most tracked managers hold, above the notices and views. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { InvestorRadar } from '@/components/investors/InvestorRadar';
import { MostHeld, mostHeld } from '@/components/investors/MostHeld';
import { getInvestors, type Investor } from '@/lib/world-radar';

afterEach(cleanup);

const read = (id: string, symbols: string[]): Investor => ({
  ...getInvestors()[0],
  id,
  name: `Manager ${id}`,
  themes: [],
  source: 'sec',
  periodEnd: '2026-09-30',
  moves: symbols.map((symbol) => ({ symbol, name: `${symbol} Inc`, action: 'new' as const })),
});
const card = () => document.querySelector('[data-most-held]');

describe('the name held by the most managers', () => {
  it('is the top of the shared list, with every name tied there', () => {
    expect(mostHeld([{ symbol: 'AAA', count: 3 }, { symbol: 'BBB', count: 2 }])).toEqual({ symbols: ['AAA'], count: 3 });
    expect(mostHeld([{ symbol: 'AAA', count: 2 }, { symbol: 'BBB', count: 2 }, { symbol: 'CCC', count: 2 }])).toEqual({ symbols: ['AAA', 'BBB', 'CCC'], count: 2 });
  });

  it('is nothing when no name is held by two managers', () => {
    expect(mostHeld([])).toBeNull();
    expect(mostHeld([{ symbol: 'AAA', count: 1 }])).toBeNull();
  });

  it('says the name, how many managers of how many, and the quarter', () => {
    render(<MostHeld shared={[{ symbol: 'AAA', count: 3 }, { symbol: 'BBB', count: 2 }]} managers={4} holdingsRead={15} quarter="30 September 2026" />);
    expect(card()?.textContent).toContain('Held by the most managers');
    expect(card()?.textContent).toContain('AAA · 3 of 4');
    expect(card()?.textContent).toContain("Among each manager's 15 largest holdings, quarter to 30 September 2026");
  });

  it('counts the names when several are tied, and names none of them as the one', () => {
    render(<MostHeld shared={[{ symbol: 'AAA', count: 2 }, { symbol: 'BBB', count: 2 }]} managers={2} holdingsRead={15} quarter={null} />);
    expect(card()?.textContent).toContain('2 names · 2 of 2');
    expect(card()?.textContent).not.toContain('quarter to');
  });
});

describe('Well-known investors', () => {
  const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('opens on that finding, above the notices and the two views', () => {
    render(<InvestorRadar investors={[read('a', ['AAA', 'BBB']), read('b', ['AAA']), read('c', ['AAA', 'CCC'])]} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(card()?.textContent).toContain('AAA · 3 of 3');
    expect(before(card()!, screen.getByText('Filings run up to 45 days late'))).toBe(true);
    expect(before(card()!, document.querySelector('[aria-label="View filings"]')!)).toBe(true);
  });

  it('draws no finding when the managers share no name, or none has a filing read', () => {
    const { unmount } = render(<InvestorRadar investors={[read('a', ['AAA']), read('b', ['BBB'])]} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(card()).toBeNull();
    unmount();
    render(<InvestorRadar investors={getInvestors().map((inv) => ({ ...inv, source: 'hand-typed' as const }))} themesBySlug={{}} smallCapSymbols={[]} />);
    expect(card()).toBeNull();
  });
});
