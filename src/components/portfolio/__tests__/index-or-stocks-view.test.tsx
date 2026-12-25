// @vitest-environment jsdom
/** The "Index fund or stocks" page, state by state. Made-up names and figures. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIVE_OR_INDEX_HREF, IndexOrStocksBody, IndexOrStocksView, sourceLines } from '@/components/portfolio/IndexOrStocksView';
import { lessonLink, namedLesson } from '@/lib/lessons';
import { indexOrStocksPage, type IndexOrStocksPage } from '@/lib/true-return/index-or-stocks-page';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));

beforeEach(() => {
  installMemoryStorage();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const series = (rows: Array<[string, number]>) => ({ dates: rows.map(([day]) => day), closes: rows.map(([, close]) => close) });
const closesOf = (rows: Array<[string, number]>) => ({ ...series(rows), lastDayFinished: true });
const held = (symbol: string, over: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({ symbol, currency: 'USD', quantity: 10, averagePrice: 100, currentPrice: 150, marketValue: 1500, purchaseDate: '2025-02-10', ...over }) as PortfolioHolding;
const said = (kind?: 'company' | 'fund') => ({ currency: 'USD', dividends: [], splits: [], closes: {}, readAt: 'now', ...(kind ? { kind } : {}) });
const market = { indices: { USD: null, AUD: null }, funds: { USD: series([['2025-02-10', 100], ['2026-01-05', 120], ['2026-12-22', 160]]), AUD: null } };
const actions = { UPPP: said('company'), GLDX: said('fund') };
const closes = { UPPP: closesOf([['2025-02-10', 100], ['2026-01-05', 130], ['2026-12-22', 150]]), SPY: closesOf([['2025-02-10', 100], ['2026-12-22', 150]]) };
const work = (holdings: PortfolioHolding[], over: Partial<Parameters<typeof indexOrStocksPage>[0]> = {}) =>
  indexOrStocksPage({ holdings, sold: { parcels: [], leftOut: [], kept: {} }, market, actions, closes, base: 'USD', ...over });
const show = (page: IndexOrStocksPage | null, holdings: PortfolioHolding[] = [], onAgain = () => {}) => render(<IndexOrStocksBody page={page} holdings={holdings} onAgain={onAgain} />);
const words = (container: HTMLElement) => container.textContent ?? '';
/** Nothing on the page may say which side did better, or what to buy. */
const SIDES = /ahead|behind|better|worse|beat|winner|should|recommend|points/i;

describe('companies beside the fund', () => {
  const holdings = [held('UPPP'), held('GLDX', { marketValue: 500 }), held('SPY', { marketValue: 6000 })];

  it('says both figures, names the fund, whose prices and the day', () => {
    const { container } = show(work(holdings), holdings);
    const top = screen.getByRole('region', { name: 'Made so far' });
    expect(top.textContent).toContain('Your companies+50.0%+US$500');
    expect(top.textContent).toContain('Same money in the fund+60.0%+US$600');
    expect(top.textContent).toContain('Held 22 months on average A short stretch says little about picking.');
    expect(top.textContent).toContain('S&P 500 fund (SPY)');
    expect(words(container)).toContain('SPY: Yahoo Finance close, Tue 22 Dec');
    expect(words(container)).not.toMatch(SIDES);
    expect(container.innerHTML).not.toMatch(/(text|fill|bg)-(positive|negative)/);
  });

  it('gives what is held by kind, with a worth and no gain for the index fund', () => {
    show(work(holdings), holdings);
    const card = screen.getByRole('region', { name: 'What you hold' });
    expect(card.textContent).toContain('Index funds75%');
    expect(card.textContent).toContain('Companies19%');
    expect(card.textContent).toContain('Not counted6%');
    expect(card.textContent).toContain('SPYUS$6,000Bought on other days, not compared');
    expect(card.textContent).not.toMatch(/[+-]US\$/);
  });

  it('names what is not counted and why', () => {
    const { container } = show(work([...holdings, held('SHPP', { purchaseDate: undefined })], { actions: { ...actions, SHPP: said('company') } }));
    expect(screen.getByRole('region', { name: 'Made so far' }).textContent).toContain('part of your companies');
    expect(container.querySelector('[data-not-counted="GLDX"]')?.textContent).toBe('GLDXAnother fund');
    expect(container.querySelector('[data-not-counted="SHPP"]')?.textContent).toContain('No purchase date saved');
    expect(screen.getByRole('link', { name: 'Add a purchase date for SHPP' }).getAttribute('href')).toBe('/holdings');
  });

  it('shortens the days on the chart without changing the figures at the top', () => {
    const { container } = show(work([held('UPPP')]));
    expect(container.querySelector('[data-mark="dashed"]')).toBeTruthy();
    const chart = () => screen.getByRole('img', { name: /^Money made from/ }).getAttribute('aria-label');
    expect(chart()).toBe('Money made from 10 Feb 2025 to 22 Dec 2026: Your companies US$500, same money in the fund US$600.');
    fireEvent.click(screen.getByRole('radio', { name: '6M' }));
    expect(chart()).toContain('from 5 Jan 2026 to 22 Dec 2026');
    expect(chart()).toContain('US$500, same money in the fund US$600');
    expect(screen.getByRole('region', { name: 'Made so far' }).textContent).toContain('+50.0%');
  });

  it('draws two bars when there is no line, and says when dividends are left out', () => {
    const { container } = show(work([held('UPPP')], { closes: null, market: { indices: { USD: market.funds.USD } } }));
    expect(container.querySelector('[data-pair-bars]')).toBeTruthy();
    expect(container.querySelector('[data-mark="hollow"]')).toBeTruthy();
    expect(words(container)).toContain('S&P 500, dividends left out');
    expect(words(container)).toContain('Same money in the index');
    expect(words(container)).toContain('10 Feb 2025 to 22 Dec 2026');
  });
});

describe('whose prices', () => {
  it('is one line when every price is from one source and day, and a line each when not', () => {
    const priced = (over: Partial<PortfolioHolding>) => held('UPPP', { priceBarDay: '2026-12-22', priceFinal: true, ...over });
    expect(sourceLines([{ name: 'SPY', day: '2026-12-22' }], [])).toEqual(['Yahoo Finance closes, Tue 22 Dec']);
    expect(sourceLines([{ name: 'SPY', day: '2026-12-21' }, { name: 'STW', day: '2026-12-22' }], [])).toEqual(['SPY: Yahoo Finance close, Mon 21 Dec', 'STW: Yahoo Finance close, Tue 22 Dec']);
    expect(sourceLines([{ name: 'SPY', day: '2026-12-22' }], [priced({ priceSource: 'Example Prices' })])[1]).toMatch(/^Your shares: Example Prices/);
  });
});

describe('every other state', () => {
  it('has no figure while it reads, and none when it could not', () => {
    const { container, unmount } = show(null);
    expect(container.querySelector('[aria-busy="true"]')?.textContent).toBe('Reading prices for your companies and the fund.');
    unmount();
    const again = vi.fn();
    for (const why of ['prices', 'sales', 'rates'] as const) {
      const failed = show({ kind: 'failed', why }, [], again);
      // Only the rules under "How this is counted" have a number in them, in the funds' own names.
      const rules = screen.getByText('How this is counted').closest('details')!;
      expect(words(failed.container).replace(words(rules), '')).not.toMatch(/\d/);
      expect(words(failed.container)).not.toMatch(/[$%]/);
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      failed.unmount();
    }
    expect(again).toHaveBeenCalledTimes(3);
  });

  it('shows a labelled example to someone with nothing yet', () => {
    show({ kind: 'nothing' });
    expect(screen.getByRole('link', { name: 'Add a holding' }).getAttribute('href')).toBe('/portfolio#add-holding');
    expect(screen.getByRole('region', { name: 'What it looks like' }).textContent).toContain('Example, not yours');
  });

  it('waits for a second day of prices', () => {
    const { container } = show(work([held('UPPP', { purchaseDate: '2026-12-22' })]));
    expect(words(container)).toContain('You bought UPPP on Tue 22 Dec.');
    expect(words(container)).not.toMatch(/%/);
  });

  it('shows index funds alone, and says there is nothing to compare', () => {
    const { container } = show(work([held('SPY')]));
    expect(words(container)).toContain('+US$500 on US$1,000 put in');
    expect(words(container)).toContain('Nothing to compare yet');
  });

  it('says there are no companies only when it is sure', () => {
    const sure = show(work([held('SPY'), held('GLDX')]));
    expect(words(sure.container)).toContain('You hold no companies.');
    sure.unmount();
    const { container } = show(work([held('SPY'), held('LOST')], { actions: { ...actions, LOST: null } }));
    expect(words(container)).not.toContain('You hold no companies');
    expect(words(container)).toContain('No company Lyra could compare.');
    expect(container.querySelector('[data-not-counted="LOST"]')?.textContent).toBe('LOSTCould not be read just now');
  });

  it('tells no company apart from none that could be counted', () => {
    const none = show(work([held('GLDX')]));
    expect(words(none.container)).toContain('No companies to compare');
    none.unmount();
    expect(words(show(work([held('UPPP', { purchaseDate: '2019-01-07' })])).container)).toContain('None of your companies could be compared');
  });
});

describe('the page', () => {
  it('opens a lesson that is there', () => {
    expect(namedLesson('how-markets-behave', 'active-or-index')?.lesson.title).toBe('Active or index');
    expect(ACTIVE_OR_INDEX_HREF).toBe(lessonLink('how-markets-behave', 'active-or-index'));
  });

  it.each([
    ['without an account', { generatedFrom: 'demo', mode: 'demo' }],
    ['on Look around', { generatedFrom: 'supabase', mode: 'supabase', lookAround: true }],
  ])('never shows the sample to a visitor %s with nothing of their own', async (_who, seen) => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const data = { ...seen, portfolio: [held('UPPP')], signals: [] } as unknown as DashboardData;
    const { container } = render(<IndexOrStocksView data={data} />);
    await waitFor(() => expect(container.querySelector('[data-index-or-stocks-page="nothing"]')).toBeTruthy());
    expect(words(container)).not.toContain('UPPP');
  });
});
