// @vitest-environment jsdom
/** The heat map on Home, a sector opened, and Portfolio's own (chart-heat-map-v3.html). */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MarketMapCard, MarketMapFailed } from '@/components/market/MarketMapCard';
import { MarketPage, SectorPage } from '@/components/market/MarketPages';
import { HoldingsMapCard } from '@/components/portfolio/HoldingsMapCard';
import { heatMarket } from '@/lib/market/heat-map';
import type { ScanListRow } from '@/lib/market/scan-list';
import { holdingsMap } from '@/lib/portfolio-map';
import { withPortfolioWeights } from '@/lib/portfolio-totals';
import type { DashboardData, PortfolioHolding, SignalRow } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, back: () => {} }), usePathname: () => '/' }));

const NOW = new Date(Date.UTC(2026, 11, 24, 1));
const TECH: Array<[string, number | null, number | null]> = [['NVDA', 4500, 1.8], ['AAPL', 3900, -0.4], ['MSFT', 3600, 0.6], ['AVGO', 1600, 2.4], ['ORCL', 60, -1], ['CRM', 50, -0.3], ['AMD', 40, 0], ['SNOW', null, 3]];
const REST: Array<[string, number | null, number | null]> = [['XOM', 480, -0.5], ['JPM', 800, 0.2], ['JNJ', 500, null]];
const rows = [...TECH, ...REST].map(([symbol, worth, dayMove]) =>
  ({ symbol, companyName: `${symbol} Inc`, price: 100, dayMove, companyValue: worth === null ? { value: null, reason: 'not_read_yet' } : { value: worth } }) as unknown as ScanListRow);
const market = heatMarket(rows, rows.map(({ symbol }) => ({ symbol, sessionDate: '2026-12-23', priceFinal: true }) as unknown as SignalRow), NOW);
const data = { latestRun: { finishedAt: '' } } as unknown as DashboardData;
const phoneMap = () => within(document.querySelector<HTMLElement>('[data-map="phone"]')!);
const text = () => document.body.textContent ?? '';

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('The market on Home', () => {
  it('counts the side with more names first, then what they did together, then what is missing', () => {
    render(<MarketMapCard market={market} />);
    // Fell: AAPL, ORCL, CRM, XOM. Rose: NVDA, MSFT, AVGO, JPM. A tie is said as fell.
    expect(text()).toContain('4 of 9 fell');
    expect(text()).toMatch(/Together they rose \d\.\d%/);
    expect(text()).toContain('US names Lyra scans, sized by company value · Wed 23 Dec');
    expect(text()).toContain('1 name has no price yet');
    expect(text()).toContain('1 not sized: no company value');
    expect(text()).toContain('Prices: Yahoo Finance, Wed close');
    expect(screen.getByRole('link', { name: 'CC BY-SA 4.0' }).getAttribute('href')).toContain('creativecommons.org');
  });

  it('opens a sector from its tile, and prints each name and move in words', () => {
    render(<MarketMapCard market={market} />);
    const tile = phoneMap().getByRole('link', { name: /^Technology \+\d/ });
    expect(tile.getAttribute('href')).toBe('/market/technology');
    for (const each of phoneMap().getAllByRole('link')) expect(each.textContent).toMatch(/([+-]\d+\.\d%|0\.0%|No price)$/);
  });

  it('keeps every sector a press away when one leaves the rest no room', () => {
    render(<MarketMapCard market={market} />);
    expect(screen.getByRole('link', { name: '3 smaller sectors' }).getAttribute('href')).toBe('/market');
  });

  it('says the prices did not load, with nothing in their place', () => {
    render(<MarketMapFailed lastRead="at 9:41 pm" />);
    expect(screen.getByRole('alert').textContent).toContain('Nothing is shown in its place.');
    expect(text()).toContain('Last good read at 9:41 pm');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(document.querySelector('[data-heat-tile]')).toBeNull();
  });
});

describe('A sector opened', () => {
  it('rings the largest, lists largest first, and moves the ring to a pressed tile', () => {
    render(<SectorPage sector="technology" read={market} data={data} />);
    expect(text()).toContain('7 of the 10 names');
    expect(phoneMap().getByRole('button', { pressed: true }).textContent).toContain('NVDA');
    const list = within(screen.getByRole('region', { name: 'Largest first' }));
    expect(list.getAllByRole('link').map((link) => link.getAttribute('href')).slice(0, 3)).toEqual(['/tickers/NVDA', '/tickers/AAPL', '/tickers/MSFT']);
    fireEvent.click(phoneMap().getByRole('button', { name: 'AAPL -0.4%' }));
    expect(phoneMap().getByRole('button', { pressed: true }).textContent).toContain('AAPL');
    expect(document.activeElement?.getAttribute('href')).toBe('/tickers/AAPL');
  });

  it('opens the rest of the list from the joined tile, so no name is out of reach', () => {
    render(<SectorPage sector="technology" read={market} data={data} />);
    expect(document.querySelector('[href="/tickers/AMD"]')).toBeNull();
    fireEvent.click(phoneMap().getByRole('button', { name: /^\d smaller/ }));
    for (const [symbol] of TECH) expect(document.querySelector(`[href="/tickers/${symbol}"]`), symbol).not.toBeNull();
    // The one with no size is said, with why, and is never on the map.
    expect(text()).toContain('1 not sized');
    expect(phoneMap().queryByRole('button', { name: /^SNOW/ })).toBeNull();
  });

  it('says a sector is not sized, not that it has no price, when no name in it has a company value', () => {
    const none = heatMarket([{ symbol: 'SNOW', companyName: 'Snow Inc', price: 100, dayMove: 3, companyValue: { value: null, reason: 'not_read_yet' } }, ...rows.slice(8)] as unknown as ScanListRow[], [], NOW);
    render(<SectorPage sector="technology" read={none} data={data} />);
    expect(text()).toContain('Not sized');
    expect(text()).not.toContain('No price');
  });

  it('draws no map for one name', () => {
    render(<SectorPage sector="energy" read={market} data={data} />);
    expect(document.querySelector('[data-map]')).toBeNull();
    expect(text()).toContain('One name here, so there is nothing to compare');
    expect(document.querySelector('[href="/tickers/XOM"]')).not.toBeNull();
  });
});

describe('Every sector', () => {
  it('has a row for each, and tells a failed read from a place with no scan', () => {
    render(<MarketPage read={market} data={data} />);
    for (const id of ['technology', 'financials', 'health', 'energy']) expect(document.querySelector(`li [href="/market/${id}"]`), id).not.toBeNull();
    cleanup();
    render(<MarketPage read="none" data={data} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(text()).toContain('No market map here.');
    cleanup();
    render(<MarketPage read={null} data={data} />);
    expect(screen.getByRole('alert').textContent).toContain("Today's prices did not load.");
  });
});

describe("Portfolio's map", () => {
  const held = (symbol: string, marketValue: number) => ({ symbol, quantity: 1, averagePrice: 1, currentPrice: 158.2, marketValue, currency: 'AUD' }) as PortfolioHolding;
  const draw = (book: PortfolioHolding[], onOpen?: (holding: PortfolioHolding) => void, whenOf: () => string | null = () => 'on Wednesday') => {
    const holdings = withPortfolioWeights(book);
    render(
      <HoldingsMapCard
        holdings={holdings}
        read={holdingsMap({ holdings, currencies: ['AUD'], into: (amount) => amount, moveOf: (holding) => (holding.symbol === 'CSL.AX' ? null : 0.8) })}
        day="Wed 23 Dec"
        whenOf={whenOf}
        hrefOf={(holding) => `/tickers/${holding.symbol}`}
        onOpen={onOpen}
        onRest={() => {}}
        source="Prices: Yahoo Finance, Wed close"
      />,
    );
  };

  it('starts at how it is sized, with no second total, and says each share', () => {
    draw([held('CBA.AX', 600), held('CSL.AX', 300), held('BHP.AX', 100)]);
    const card = screen.getByRole('region', { name: 'What you hold, by size' });
    expect(card.textContent!.startsWith('Sized by how much you hold')).toBe(true);
    expect(card.textContent).not.toMatch(/portfolio today|worth/i);
    expect(card.textContent).toContain('1 name has no price yet');
    expect(phoneMap().getByRole('link', { name: 'CSL.AX No price' }).closest('[data-shade]')!.getAttribute('data-shade')).toBe('flat');
    expect(text()).toContain('60% of yours');
  });

  it('gives a named row its move with its day, and no move when the day is not known', () => {
    const book = [held('CBA.AX', 600), held('CSL.AX', 300), held('BHP.AX', 100)];
    // The list beside the map on a wide screen: each row has the name's price, which a map tile does not.
    const rows = () => [...document.querySelectorAll('li')].map((row) => row.textContent ?? '').filter((row) => row.includes('A$158.20'));
    draw(book);
    expect(rows().find((row) => row.startsWith('CBA.AX'))).toContain('+0.8% Wed');
    cleanup();
    draw(book, undefined, () => null);
    const cba = rows().find((row) => row.startsWith('CBA.AX'))!;
    expect(cba).toContain('Day not known');
    expect(cba).not.toContain('0.8%');
    // A name with no price still says so.
    expect(rows().find((row) => row.startsWith('CSL.AX'))).toContain('No price yet');
  });

  it('is taller on a phone past five names, so more of them have a tile of their own', () => {
    const worth = [7520, 6972, 5412, 3816, 3420, 3150, 2340, 1724, 1284, 840];
    const book = worth.map((each, index) => held(`N${index}.AX`, each));
    const own = () => phoneMap().getAllByRole('link').length;
    draw(book.slice(0, 5));
    expect(document.querySelector('[data-map="phone"]')!.className).toContain('h-[220px]');
    cleanup();
    draw(book);
    expect(document.querySelector('[data-map="phone"]')!.className).toContain('h-[320px]');
    expect(own()).toBeGreaterThanOrEqual(6);
    expect(text()).not.toContain('too small to label');
  });

  it('opens a holding in the page on a phone', () => {
    const open = vi.fn();
    draw([held('CBA.AX', 600), held('BHP.AX', 400)], open);
    fireEvent.click(phoneMap().getByRole('button', { name: /^BHP\.AX/ }));
    expect(open.mock.calls[0]![0].symbol).toBe('BHP.AX');
  });

  it('draws no map and no total for one holding', () => {
    draw([held('CBA.AX', 600)]);
    expect(text()).toBe('You hold 1 name, so there is nothing to compare yet');
  });
});
