// @vitest-environment jsdom
/**
 * Commodities as explore-commodities.html draws it. A row leads with a price and the day's move only
 * where Lyra records that material's future; the rest show no figure, and the notes are called samples.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommoditiesCard, CommoditiesFailed, CommodityOpened, type ExposedRow } from '@/components/CommoditiesCard';
import { COMMODITIES, commodityBySlug, commoditySlug } from '@/lib/commodities';
import type { CommodityPrice } from '@/lib/world/commodity-prices';
import type { MonthlyPrices } from '@/lib/world/monthly-prices';
import { bareDollars } from '../../../tests/setup/bare-dollars';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

afterEach(cleanup);

const FIGURE = /\$\s?\d|[+-]\d+(\.\d+)?%/;
const rows = () => within(screen.getByRole('region', { name: 'Materials' })).getAllByRole('listitem');
const rowOf = (name: string) => rows().find((li) => within(li).queryByText(name))!;
/** What the server hands the page when gold and crude oil are the recorded futures. */
const PRICES: Record<string, CommodityPrice> = {
  Gold: { price: 4545, dayPct: 1, session: '2026-12-23', per: 'troy ounce' },
  'Crude oil': { price: 58.5, dayPct: -2.5, session: '2026-12-23', per: 'barrel' },
};
const MONTHLY: MonthlyPrices = {
  status: 'ok',
  prices: {
    Nickel: { price: 15645.92, monthPct: 1.36, month: '2026-11', per: 'tonne' },
    Uranium: { price: 73.2, monthPct: null, month: '2026-11', per: 'pound' },
    'Rare earths': { price: 8739.43, monthPct: -1.75, month: '2026-11', per: 'tonne', product: 'rare earth carbonate' },
  },
};
const copper = COMMODITIES.find((c) => c.name === 'Copper')!;
const gold = COMMODITIES.find((c) => c.name === 'Gold')!;

describe('CommoditiesCard', () => {
  it('shows five materials with where they come from, then every one on Show all', () => {
    render(<CommoditiesCard />);
    expect(rows()).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: `Show all ${COMMODITIES.length}` }));
    expect(rows()).toHaveLength(COMMODITIES.length);
    for (const c of COMMODITIES) {
      expect(screen.getByText(c.name)).toBeTruthy();
      expect(screen.getAllByText(c.from).length).toBeGreaterThan(0);
    }
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
  });

  it('with no recorded price, says there are none and shows no price or daily move', () => {
    const { container } = render(<CommoditiesCard />);
    const notice = screen.getByRole('status');
    expect(within(notice).getByText('Sample commentary.')).toBeTruthy();
    expect(within(notice).getByText('No prices yet.')).toBeTruthy();
    expect(container.textContent).not.toMatch(FIGURE);
  });

  it('leads a row with its price and the day move where one is recorded, and shows no figure on the rest', () => {
    render(<CommoditiesCard prices={PRICES} />);
    fireEvent.click(screen.getByRole('button', { name: `Show all ${COMMODITIES.length}` }));
    expect(within(rowOf('Gold')).getByText('US$4,545 +1.0%')).toBeTruthy();
    expect(within(rowOf('Crude oil')).getByText('US$58.50 -2.5%')).toBeTruthy();
    expect(bareDollars(document.body)).toEqual([]);
    for (const c of COMMODITIES.filter((c) => !PRICES[c.name])) expect(rowOf(c.name).textContent).not.toMatch(FIGURE);
    expect(within(screen.getByRole('status')).getByText(`Prices for 2 of ${COMMODITIES.length} so far.`)).toBeTruthy();
    expect(screen.getByText("Futures prices are Yahoo Finance's, in US dollars, at the close Wed 23 Dec.")).toBeTruthy();
  });

  it('dates a price itself when its close is older than the day the notice gives', () => {
    render(<CommoditiesCard prices={{ ...PRICES, Gold: { ...PRICES.Gold!, session: '2026-12-22' } }} />);
    expect(screen.getByText(/at the close Wed 23 Dec/)).toBeTruthy();
    expect(rowOf('Gold').textContent).toContain('Close Tue 22 Dec');
    fireEvent.click(screen.getByRole('button', { name: `Show all ${COMMODITIES.length}` }));
    expect(rowOf('Crude oil').textContent).not.toContain('Close');
  });

  it('gives a monthly average as one: its month, no move beside it, and whose it is', () => {
    render(<CommoditiesCard prices={PRICES} monthly={MONTHLY} />);
    fireEvent.click(screen.getByRole('button', { name: `Show all ${COMMODITIES.length}` }));
    expect(within(rowOf('Nickel')).getByText('US$15,646')).toBeTruthy();
    expect(rowOf('Nickel').textContent).toContain('November average, per tonne');
    expect(within(rowOf('Uranium')).getByText('US$73.20')).toBeTruthy();
    // A move over a month is not the day's move the rows above it give.
    for (const name of ['Nickel', 'Uranium', 'Rare earths']) expect(rowOf(name).textContent).not.toMatch(/%/);
    expect(rowOf('Rare earths').textContent).toContain('November average, per tonne of rare earth carbonate');
    expect(rowOf('Gold').textContent).toContain('per troy ounce');
    expect(rowOf('Gold').textContent).not.toContain('average');
    const notice = within(screen.getByRole('status'));
    expect(notice.getByText(`Prices for 5 of ${COMMODITIES.length} so far.`)).toBeTruthy();
    expect(notice.getByText('Monthly averages are in US dollars.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'International Monetary Fund, Primary Commodity Prices' }).getAttribute('href')).toBe('https://data.imf.org/en/datasets/IMF.RES:PCPS');
  });

  it('says the monthly averages did not load, and shows no figure for them', () => {
    render(<CommoditiesCard prices={PRICES} monthly={{ status: 'failed' }} />);
    expect(screen.getByText('Monthly averages did not load.')).toBeTruthy();
    expect(rowOf('Uranium').textContent).not.toMatch(FIGURE);
  });

  it('shows the price alone when the move is not known, never +0.0%', () => {
    render(<CommoditiesCard prices={{ Gold: { ...PRICES.Gold!, dayPct: null } }} />);
    expect(within(rowOf('Gold')).getByText('US$4,545')).toBeTruthy();
    expect(rowOf('Gold').textContent).not.toMatch(/%/);
  });

  it("leads with the render's five, in its order, each opening its own page", () => {
    render(<CommoditiesCard />);
    const lead = ['Copper', 'Gold', 'Uranium', 'Natural gas', 'Lithium'];
    expect(rows().map((li) => li.querySelector('a')?.getAttribute('href'))).toEqual(lead.map((name) => `/commodities/${commoditySlug(name)}`));
    for (const c of COMMODITIES) expect(commodityBySlug(commoditySlug(c.name))).toBe(c);
    expect(commodityBySlug('Crude-Oil')?.name).toBe('Crude oil');
    expect(commodityBySlug('unobtainium')).toBeUndefined();
  });

  it('narrows the list with the chips and keeps the no-prices notice in view', () => {
    render(<CommoditiesCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Energy' }));
    expect(screen.getByText('Crude oil')).toBeTruthy();
    expect(screen.queryByText('Gold')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Metals' }));
    expect(screen.getByText('Gold')).toBeTruthy();
    expect(screen.queryByText('Crude oil')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'AI build-out' }));
    const ai = COMMODITIES.filter((c) => c.ai).length;
    if (ai > 5) fireEvent.click(screen.getByRole('button', { name: `Show all ${ai}` }));
    expect(rows()).toHaveLength(ai);
    expect(screen.getByText('No prices yet.')).toBeTruthy();
  });
});

describe('a commodity opened', () => {
  const company = (symbol: string, over: Partial<ExposedRow> = {}): ExposedRow => ({ symbol, company: `Example ${symbol} · Grid equipment`, price: '$10.00', move: '+1.2%', tone: 'up', ...over });

  it('with no recorded price: the note, the build-out line, and no figure anywhere', () => {
    const { container } = render(<CommodityOpened commodity={copper} companies={[]} />);
    expect(screen.getByText(copper.note)).toBeTruthy();
    expect(screen.getByText('Tied to the AI build-out.')).toBeTruthy();
    expect(within(screen.getByRole('status')).getByText('No price yet.')).toBeTruthy();
    expect(container.textContent).not.toMatch(FIGURE);
    expect(screen.queryByText('Scanned companies exposed')).toBeNull();
  });

  it('with a recorded price: the price in its unit, the move and the day of the close', () => {
    render(<CommodityOpened commodity={gold} price={PRICES.Gold} companies={[]} />);
    expect(screen.getByText('Price per troy ounce')).toBeTruthy();
    expect(screen.getByText('US$4,545')).toBeTruthy();
    expect(screen.getByText('+1.0% since the close before')).toBeTruthy();
    expect(screen.queryByText(/on the day/)).toBeNull();
    expect(screen.getByText(/At the close Wed 23 Dec/)).toBeTruthy();
    expect(screen.queryByText('No price yet.')).toBeNull();
    // Gold is not tied to the build-out, so the line is left out.
    expect(screen.queryByText('Tied to the AI build-out.')).toBeNull();
  });

  it('with a monthly average: its unit, its product, its month, the month it is compared with, and a link to the source', () => {
    const material = (name: string) => COMMODITIES.find((c) => c.name === name)!;
    render(<CommodityOpened commodity={material('Rare earths')} monthly={MONTHLY} companies={[]} />);
    expect(screen.getByText('Price per tonne of rare earth carbonate')).toBeTruthy();
    expect(screen.getByText('US$8,739')).toBeTruthy();
    expect(screen.getByText('-1.8% on October')).toBeTruthy();
    expect(screen.getByText('US dollars · Average for November 2026')).toBeTruthy();
    expect(screen.getByText('The price is an average for the month.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'International Monetary Fund, Primary Commodity Prices' }).getAttribute('href')).toBe('https://data.imf.org/en/datasets/IMF.RES:PCPS');
    expect(screen.queryByText(/close|on the day/)).toBeNull();
  });

  it('compares January with December', () => {
    const january: MonthlyPrices = { status: 'ok', prices: { Nickel: { price: 15000, monthPct: 2, month: '2027-01', per: 'tonne' } } };
    render(<CommodityOpened commodity={COMMODITIES.find((c) => c.name === 'Nickel')!} monthly={january} companies={[]} />);
    expect(screen.getByText('+2.0% on December')).toBeTruthy();
  });

  it('says a monthly price did not load only where there is one to load', () => {
    render(<CommodityOpened commodity={COMMODITIES.find((c) => c.name === 'Nickel')!} monthly={{ status: 'failed' }} companies={[]} />);
    expect(screen.getByText('The monthly price did not load.')).toBeTruthy();
    cleanup();
    render(<CommodityOpened commodity={copper} monthly={{ status: 'failed' }} companies={[]} />);
    expect(screen.getByText('No price yet.')).toBeTruthy();
  });

  it('lists the scanned companies exposed, each leading with its price and move and opening its ticker page', () => {
    render(<CommodityOpened commodity={copper} companies={[company('AAA'), company('BBB', { move: undefined, tone: 'flat' })]} />);
    const list = within(screen.getByRole('region', { name: 'Scanned companies exposed' }));
    const [first, second] = list.getAllByRole('listitem');
    expect(within(first!).getByText('$10.00')).toBeTruthy();
    expect(within(first!).getByText('+1.2%')).toBeTruthy();
    expect(within(first!).getByRole('link').getAttribute('href')).toBe('/tickers/AAA');
    // A move that was not read is left out, never written as +0.0%.
    expect(second!.textContent).not.toMatch(/%/);
    expect(screen.getByText(/not from filings/)).toBeTruthy();
  });

  it('shows five companies, then every one on Show all', () => {
    const many = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG'].map((symbol) => company(symbol));
    render(<CommodityOpened commodity={copper} companies={many} />);
    const list = () => within(screen.getByRole('region', { name: 'Scanned companies exposed' })).getAllByRole('listitem');
    expect(list()).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    expect(list()).toHaveLength(7);
  });

  it('says so when the scan could not be read, in place of an empty list', () => {
    render(<CommodityOpened commodity={copper} companies={[]} scanUnread />);
    expect(screen.getByText('Scanned companies did not load.')).toBeTruthy();
  });
});

describe('the page did not load', () => {
  it('shows one notice and Try again, and nothing that could be out of date', () => {
    const { container } = render(<CommoditiesFailed />);
    expect(within(screen.getByRole('alert')).getByText('This page did not load.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    for (const c of COMMODITIES) expect(screen.queryByText(c.name)).toBeNull();
    expect(container.textContent).not.toMatch(FIGURE);
  });
});
