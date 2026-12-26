// @vitest-environment jsdom
/** Portfolio's first card (portfolio-v3.html): the holdings against the S&P 500, as one line or a line for each holding. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { takeHandOver } from '@/lib/hand-over';
import { AgainstIndexCard } from '@/components/portfolio/AgainstIndexCard';
import { requestHoldingActions } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestPortfolioFrame } from '@/lib/request-portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

vi.mock('@/lib/request-portfolio-frame', () => ({ requestPortfolioFrame: vi.fn() }));
vi.mock('@/lib/request-holding-closes', () => ({ requestHoldingCloses: vi.fn() }));
vi.mock('@/lib/request-holding-actions', async (original) => ({
  ...(await original<typeof import('@/lib/request-holding-actions')>()),
  requestHoldingActions: vi.fn(),
}));

// 27 November is the day a week back from the last close.
const DAYS = ['2026-01-02', '2026-01-05', '2026-06-01', '2026-11-27', '2026-12-02', '2026-12-03', '2026-12-04'];
const on = (closes: number[]) => ({ dates: DAYS, closes });
const index = on([98, 100, 110, 117, 118, 119, 120]);
const nvda = on([95, 100, 130, 144, 146, 148, 150]);
const cba = on([95, 100, 104, 105, 106, 107, 108]);
const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, marketValue: 1500, currency: 'USD', purchaseDate: '2026-01-05', ...patch }) as PortfolioHolding;

const frame = vi.mocked(requestPortfolioFrame);
const closes = vi.mocked(requestHoldingCloses);

beforeEach(() => {
  frame.mockResolvedValue({ audPerUsd: 1.5, rateSession: '2026-12-04', indices: { USD: index, AUD: null } });
  closes.mockResolvedValue({ NVDA: nvda, AMD: nvda, 'CBA.AX': cba });
  vi.mocked(requestHoldingActions).mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const theCard = () => screen.getByRole('region', { name: 'Your holdings against the S&P 500' });
const radio = (card: HTMLElement, name: string) => within(card).getByRole('radio', { name });

describe('a book in US dollars', () => {
  it('opens on your one line since you bought: the gap, both percents, and the index named as the same money', async () => {
    render(<AgainstIndexCard holdings={[held({})]} />);
    const card = theCard();
    // While the figures are read the card says so and draws an outline, not a chart.
    expect(card.getAttribute('aria-busy')).toBe('true');
    expect(within(card).getByText('Reading the daily prices')).toBeTruthy();
    expect(within(card).queryByRole('img')).toBeNull();
    expect(within(card).queryByText(/Yahoo/)).toBeNull();

    expect(await within(card).findByText('+30.0 points')).toBeTruthy();
    expect(card.getAttribute('aria-busy')).toBeNull();
    expect(within(card).getByText('You against the S&P 500')).toBeTruthy();
    expect(within(card).getByText('+50.0% against +20.0%')).toBeTruthy();
    expect(within(card).getByText('Since you bought, to Fri 4 Dec.')).toBeTruthy();
    expect(within(card).getByText('Price only on both sides: no dividends in either.')).toBeTruthy();
    expect(within(card).getByText('Daily closes: Yahoo Finance')).toBeTruthy();
    expect(radio(card, 'You').getAttribute('aria-checked')).toBe('true');
    expect(radio(card, 'Since bought').getAttribute('aria-checked')).toBe('true');
    expect(within(card).getByRole('img', { name: 'Your return since you bought, +50.0%, against the same money in the S&P 500, +20.0%' })).toBeTruthy();
    expect(within(card).getByRole('list', { name: 'Lines in the chart' }).textContent).toBe('S&P 500, same money+20.0%');
    // Since bought reads the long history; a period reads a year.
    expect(closes).toHaveBeenCalledWith('NVDA', '5y');
  });

  it('draws a line for each holding in its own colour under By holding, and keeps the figure over it', async () => {
    const { container } = render(<AgainstIndexCard holdings={[held({}), held({ symbol: 'AMD', marketValue: 3000 })]} />);
    const card = theCard();
    // 4,500 on 2,000 paid is 125%, against 20%.
    expect(await within(card).findByText('+105.0 points')).toBeTruthy();
    fireEvent.click(radio(card, 'By holding'));

    expect(within(card).getByRole('img', { name: 'Each holding since you bought it: AMD +50.0%, NVDA +50.0%. The S&P 500 +20.0%' })).toBeTruthy();
    const keys = [...within(card).getByRole('list', { name: 'Holdings in the chart' }).querySelectorAll('li')].map((key) => key.textContent);
    expect(keys).toEqual(['AMD+50.0%', 'NVDA+50.0%', 'S&P 500+20.0%']);
    // The largest holding takes the first colour, and each line has its own.
    expect(container.querySelector('[data-line="AMD"]')?.getAttribute('class')).toContain('stroke-series-1');
    expect(container.querySelector('[data-line="NVDA"]')?.getAttribute('class')).toContain('stroke-series-2');
    expect(within(card).getByText('+105.0 points')).toBeTruthy();
    expect(within(card).getByText('Each line starts on the day you bought.')).toBeTruthy();
  });

  it('names a week as a period line, measured another way, and reads a year of closes for it', async () => {
    render(<AgainstIndexCard holdings={[held({})]} />);
    const card = theCard();
    await within(card).findByText('+30.0 points');
    fireEvent.click(radio(card, '1W'));

    // 144 to 150 is 4.2%; the index's 117 to 120 is 2.6%.
    expect(await within(card).findByText('+1.6 points')).toBeTruthy();
    expect(within(card).getByText('Your holdings against the S&P 500')).toBeTruthy();
    expect(within(card).getByText('+4.2% against +2.6%')).toBeTruthy();
    expect(within(card).getByText('The week to Fri 4 Dec.')).toBeTruthy();
    expect(within(card).getByText('Each day, the price move of what you held.')).toBeTruthy();
    expect(within(card).getByRole('list', { name: 'Lines in the chart' }).textContent).toBe('S&P 500+2.6%');
    expect(closes).toHaveBeenCalledWith('NVDA', '1y');
    expect(radio(card, '1W').getAttribute('aria-checked')).toBe('true');
  });

  it('keeps the figure\'s own days over By holding, and says what the legend\'s index covers', async () => {
    render(<AgainstIndexCard holdings={[held({ purchaseDate: '2026-12-02' })]} />);
    const card = theCard();
    await within(card).findByText(/points$/);
    fireEvent.click(radio(card, '1W'));
    fireEvent.click(radio(card, 'By holding'));
    // Bought two days before the end: 146 to 150 is 2.7%, and the index over those same days 118 to 120 is 1.7%.
    expect(await within(card).findByText('+2.7% against +1.7%')).toBeTruthy();
    expect(within(card).getByText('From Wed 2 Dec, the first day you held, to Fri 4 Dec.')).toBeTruthy();
    // The legend's index covers the whole week, and the card says so.
    expect(within(card).getByRole('list', { name: 'Holdings in the chart' }).textContent).toBe('NVDA+2.7%S&P 500+2.6%');
    expect(within(card).getByText('The week to Fri 4 Dec.')).toBeTruthy();
    expect(within(card).getByText('The S&P 500 is measured from 27 Nov 2026, the first day drawn.')).toBeTruthy();
  });

  it('keeps how much of the book the figure is for over By holding, since bought and over a period', async () => {
    render(<AgainstIndexCard holdings={[held({}), held({ symbol: 'AMD', purchaseDate: undefined, marketValue: 500 })]} />);
    const card = theCard();
    await within(card).findByText('Part of your holdings against the S&P 500');
    fireEvent.click(radio(card, 'By holding'));
    expect(within(card).getByText('1 of your 2 holdings, 75% of their value.')).toBeTruthy();
    fireEvent.click(radio(card, '1W'));
    // Over a week AMD has a line, though the figure cannot count it.
    expect(await within(card).findByRole('img', { name: /^Each holding over the week: NVDA .*AMD / })).toBeTruthy();
    expect(within(card).getByText('Part of your holdings against the S&P 500')).toBeTruthy();
    expect(within(card).getByText('Left out: AMD (no purchase date).')).toBeTruthy();
    expect(within(card).getByRole('link', { name: 'Open AMD to add its purchase date' })).toBeTruthy();
  });

  it('gives two purchases\' figure and the legend\'s index apart, with the day the index is from', async () => {
    render(<AgainstIndexCard holdings={[held({}), held({ symbol: 'AMD', purchaseDate: '2026-12-02', averagePrice: 146, marketValue: 1500 })]} />);
    const card = theCard();
    await within(card).findByText(/points$/);
    fireEvent.click(radio(card, 'By holding'));
    // 1,000 from January made 200 in the index and 1,460 from December about 25: 9.1% on the 2,460, not the index's 20%.
    expect(within(card).getByText('+22.0% against +9.1%')).toBeTruthy();
    expect(within(card).getByRole('list', { name: 'Holdings in the chart' }).textContent).toContain('S&P 500+20.0%');
    expect(within(card).getByText('The S&P 500 is measured from 5 Jan 2026, the first day drawn.')).toBeTruthy();
  });

  it('says a figure is for part of the holdings, and gives a way to the one left out', async () => {
    render(<AgainstIndexCard holdings={[held({}), held({ symbol: 'AMD', purchaseDate: undefined, marketValue: 500 })]} />);
    const card = theCard();
    expect(await within(card).findByText('Part of your holdings against the S&P 500')).toBeTruthy();
    expect(within(card).getByText('1 of your 2 holdings, 75% of their value.')).toBeTruthy();
    expect(within(card).getByText('Since you bought, to Fri 4 Dec.')).toBeTruthy();
    expect(within(card).getByText('Left out: AMD (no purchase date).')).toBeTruthy();
    const way = within(card).getByRole('link', { name: 'Open AMD to add its purchase date' });
    expect(way.getAttribute('href')).toBe('/holdings');
    // Its own box, so the line of actions keeps its height.
    expect(way.parentElement!.classList.contains('contents')).toBe(false);
    document.addEventListener('click', (event) => event.preventDefault(), { capture: true, once: true });
    fireEvent.click(way);
    expect(takeHandOver('purchase-date')).toBe('AMD');
  });
});

describe('a book with Australian dollar holdings', () => {
  /** The bank's rate on each of the days above: one US dollar is A$1.50 throughout. */
  const RATES = { dates: DAYS, audPerUsd: DAYS.map(() => 1.5), source: 'European Central Bank', readOn: '2026-12-05' };
  const both = [held({ symbol: 'CBA.AX', currency: 'AUD' }), held({})];

  it("draws US and Australian shares as one line in Australian dollars, and names the rates' source when opened", async () => {
    frame.mockResolvedValue({ audPerUsd: 1.5, rateSession: '2026-12-04', indices: { USD: index, AUD: null }, rates: RATES });
    render(<AgainstIndexCard holdings={both} />);
    const card = theCard();
    // A$1,500 of NVDA and A$1,000 of CBA paid; now A$2,250 and A$1,500: 3,750 on 2,500. The index is up 20% in either money at one rate.
    expect(await within(card).findByText('+30.0 points')).toBeTruthy();
    expect(within(card).getByText('+50.0% against +20.0%')).toBeTruthy();
    expect(radio(card, 'You').getAttribute('aria-checked')).toBe('true');
    expect(within(card).getByRole('img', { name: 'Your return since you bought, +50.0%, against the same money in the S&P 500, +20.0%' })).toBeTruthy();
    for (const said of ["Both lines are in Australian dollars, each day at that day's exchange rate.", "Today's values use the rate of 4 Dec, the day the S&P 500 last closed.", 'Exchange rates: European Central Bank.', 'Daily rates, worked out by Lyra from the euro rate of each dollar.']) {
      expect(card.textContent, said).toContain(said);
    }
    expect(card.textContent).not.toContain('ASX 200');
    // By holding draws each share in its own currency: the money is then said of the figure, and the bank is still named.
    fireEvent.click(radio(card, 'By holding'));
    await within(card).findByRole('list', { name: 'Holdings in the chart' });
    expect(card.textContent).not.toContain('Both lines');
    expect(card.textContent).toContain("The figure above is in Australian dollars, each day at that day's exchange rate.");
    expect(card.textContent).toContain("Each line here is in its share's own currency.");
    expect(card.textContent).toContain('Exchange rates: European Central Bank.');
  });

  it('keeps the switch and says why when the daily rates were not read: no line from a single rate, and By holding still draws', async () => {
    render(<AgainstIndexCard holdings={both} />);
    const card = theCard();
    expect(await within(card).findByText('The daily exchange rates could not be read just now, so no one line is drawn.')).toBeTruthy();
    expect(radio(card, 'You').getAttribute('aria-checked')).toBe('true');
    expect(within(card).queryByRole('img')).toBeNull();
    expect(card.textContent).not.toMatch(/points|same money/);
    fireEvent.click(radio(card, 'By holding'));
    expect(await within(card).findByRole('img', { name: 'Each holding since you bought it: NVDA +50.0%, CBA.AX +8.0%. The S&P 500 +20.0%' })).toBeTruthy();
  });

  it('draws a line for each holding only, with no one figure, when nothing held is in US dollars', async () => {
    render(<AgainstIndexCard holdings={[held({ symbol: 'CBA.AX', currency: 'AUD' })]} />);
    const card = theCard();
    expect(await within(card).findByRole('img', { name: /^Each holding since you bought it: CBA\.AX \+8\.0%/ })).toBeTruthy();
    // No "You" view to choose, and the period switch is still there.
    expect(within(card).queryByRole('radiogroup', { name: 'What the chart draws' })).toBeNull();
    expect(within(card).getByRole('radiogroup', { name: 'Period' })).toBeTruthy();
    expect(card.textContent).not.toMatch(/points|exchange rate|You against|same money/);
  });
});

describe('a book with no purchase dates, as a broker file brings it', () => {
  it('opens on the year, where every holding has a line, and Since bought says what is missing', async () => {
    const names = ['CBA.AX', 'AMD', 'NVDA', 'MSFT', 'TSLA'];
    closes.mockResolvedValue(Object.fromEntries(names.map((symbol) => [symbol, cba])));
    render(<AgainstIndexCard holdings={names.map((symbol) => held({ symbol, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', purchaseDate: undefined }))} />);
    const card = theCard();
    expect(await within(card).findByRole('img', { name: /^Each holding over the year: / })).toBeTruthy();
    expect(radio(card, '1Y').getAttribute('aria-checked')).toBe('true');
    expect(within(card).getByRole('list', { name: 'Holdings in the chart' }).querySelectorAll('li')).toHaveLength(6);

    fireEvent.click(radio(card, 'Since bought'));
    // The largest first: CBA's 1,500 Australian dollars is less than the others' 1,500 US dollars.
    expect(await within(card).findByText('No line for AMD, MSFT, NVDA and 2 more (no purchase date).')).toBeTruthy();
    expect(within(card).queryByRole('img')).toBeNull();
    // The first few can be opened from the card; the sentence counts the rest.
    expect(within(card).getAllByRole('link').map((link) => link.textContent)).toEqual(['Open AMD', 'Open MSFT', 'Open NVDA']);
  });

  it('opens on By holding for a US dollar book too, with You one tap away to say what is missing', async () => {
    render(<AgainstIndexCard holdings={[held({ purchaseDate: undefined })]} />);
    const card = theCard();
    expect(await within(card).findByRole('img', { name: /^Each holding over the year: / })).toBeTruthy();
    expect(radio(card, 'By holding').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(radio(card, 'You'));
    expect(within(card).getByText('Left out: NVDA (no purchase date).')).toBeTruthy();
    expect(within(card).queryByRole('img')).toBeNull();
  });
});

describe('holdings that are not the reader\'s own', () => {
  it('takes its names from the page: the region, the figure and the switch', async () => {
    const labels = { since: 'A sample against the S&P 500', period: 'Sample holdings against the S&P 500', part: 'Part of the sample against the S&P 500', one: 'Together', bought: 'Since each was bought', held: 'the sample holdings', buyDay: 'the day it was bought' };
    render(<AgainstIndexCard holdings={[held({})]} labels={labels} />);
    const card = screen.getByRole('region', { name: 'Sample holdings against the S&P 500' });
    expect(await within(card).findByText('A sample against the S&P 500')).toBeTruthy();
    expect(radio(card, 'Together').getAttribute('aria-checked')).toBe('true');
    expect(within(card).queryByRole('radio', { name: 'You' })).toBeNull();
  });
});

describe('its room while the prices are read, where only a line for each holding is drawn', () => {
  const book = [held({ symbol: 'CBA.AX', currency: 'AUD', marketValue: 1080, currentPrice: 108, priceBarDay: '2026-12-04' })];

  it('has the names and the sentences it is about to say, unseen, and says what it is reading', async () => {
    const { container } = render(<AgainstIndexCard holdings={book} />);
    const card = theCard();
    const room = container.querySelector('[data-kept-room="reading"] [data-room-shape]')!;
    expect(room.getAttribute('aria-hidden')).toBe('true');
    expect(room.textContent).toContain('CBA.AX+8.0%');
    expect(room.textContent).toContain('Daily closes: Yahoo Finance');
    expect(within(card).getByText('Since you bought, to Fri 4 Dec.').closest('[aria-hidden]')).toBeTruthy();
    expect(within(card).getByText('Reading the daily prices')).toBeTruthy();
    // Nothing of it is a list, a link or a picture to a screen reader.
    expect(within(card).queryByRole('list')).toBeNull();

    expect(await within(card).findByRole('list', { name: 'Holdings in the chart' })).toBeTruthy();
    expect(container.querySelector('[data-kept-room]')).toBeNull();
    expect(within(card).getAllByText('Since you bought, to Fri 4 Dec.')).toHaveLength(1);
    expect(within(card).getByText('Since you bought, to Fri 4 Dec.').closest('[aria-hidden]')).toBeNull();
  });

  it('leaves no room behind when there is nothing to draw', async () => {
    frame.mockResolvedValue(null);
    const { container } = render(<AgainstIndexCard holdings={book} />);
    expect(container.querySelector('[data-kept-room]')).toBeTruthy();
    expect(await within(theCard()).findByText('The S&P 500 could not be read just now.')).toBeTruthy();
    expect(container.querySelector('[data-kept-room], [data-room-shape], [data-skeleton]')).toBeNull();
    expect(within(theCard()).queryByText(/Yahoo/)).toBeNull();
  });
});

describe('when the figures cannot be read', () => {
  it('says the index could not be read, draws no chart and raises no alert', async () => {
    frame.mockResolvedValue(null);
    render(<AgainstIndexCard holdings={[held({})]} />);
    const card = theCard();
    expect(await within(card).findByText('The S&P 500 could not be read just now.')).toBeTruthy();
    // Nothing was read, so no source is named.
    expect(within(card).queryByText(/Yahoo/)).toBeNull();
    expect(within(card).getByText('So no chart is drawn, and nothing here is a sample.')).toBeTruthy();
    expect(within(card).queryByRole('img')).toBeNull();
    expect(card.textContent).not.toMatch(/points/);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the figure and says there is no line when the daily prices were not read', async () => {
    closes.mockResolvedValue(null);
    render(<AgainstIndexCard holdings={[held({})]} />);
    const card = theCard();
    expect(await within(card).findByText('+30.0 points')).toBeTruthy();
    expect(within(card).getByText('No line is drawn: the daily prices of every holding counted could not be read.')).toBeTruthy();
    expect(within(card).queryByRole('img')).toBeNull();
  });

  it('names no source when the answer came back with no closes in it', async () => {
    frame.mockResolvedValue({ audPerUsd: null, rateSession: null, indices: { USD: null, AUD: null } });
    closes.mockResolvedValue({});
    render(<AgainstIndexCard holdings={[held({})]} />);
    const card = theCard();
    await waitFor(() => expect(card.getAttribute('aria-busy')).toBeNull());
    expect(within(card).queryByRole('img')).toBeNull();
    expect(within(card).queryByText(/Yahoo/)).toBeNull();
  });

  it.each([
    ['only the index', { USD: index, AUD: null }, {}],
    ["only a holding's closes", { USD: null, AUD: null }, { NVDA: nvda }],
  ])('names the source when %s came back', async (_what, indices, read) => {
    frame.mockResolvedValue({ audPerUsd: null, rateSession: null, indices });
    closes.mockResolvedValue(read);
    render(<AgainstIndexCard holdings={[held({})]} />);
    expect(await within(theCard()).findByText('Daily closes: Yahoo Finance')).toBeTruthy();
  });

  it('draws nothing at all for no holdings', () => {
    const { container } = render(<AgainstIndexCard holdings={[]} />);
    expect(container.textContent).toBe('');
  });
});
