// @vitest-environment jsdom
/** What you would keep after tax, on made-up holdings and sales. */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AfterTaxView } from '@/components/portfolio/AfterTaxView';
import { forgetPortfolioFrame } from '@/lib/request-portfolio-frame';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }), usePathname: () => '/portfolio/after-tax' }));

const holding = (symbol: string, averagePrice: number, currentPrice: number, purchaseDate: string | null, patch: Partial<PortfolioHolding> = {}) => ({
  id: symbol, symbol, currency: 'AUD', quantity: 100, averagePrice, currentPrice, marketValue: currentPrice * 100, purchaseDate,
  unrealisedPnl: 0, unrealisedPnlPercent: 0, portfolioWeight: 0, priceBarDay: '2026-12-22', priceFinal: true, ...patch,
}) as unknown as PortfolioHolding;
// Worth 24,000: a gain of 4,000 over 12 months and 2,000 under.
const HELD = [holding('BHP.AX', 100, 140, '2024-02-01'), holding('CBA.AX', 80, 100, '2026-08-03')];
const sale = (symbol: string, boughtOn: string, soldOn: string, cost: number, worth: number) => ({ symbol, currency: 'AUD', shares: 10, sharesToday: 10, boughtOn, cost, soldOn, worth });
const SOLD = [sale('WES.AX', '2024-02-01', '2026-09-01', 3000, 4800), sale('CSL.AX', '2026-08-03', '2026-10-01', 2000, 1600)];
const data = (portfolio: PortfolioHolding[], patch: Partial<DashboardData> = {}) => ({ mode: 'supabase', generatedFrom: 'supabase', portfolio, signals: [], ...patch }) as unknown as DashboardData;

let sales: { status: number; body: unknown };
const sold = (parcels: unknown[]) => { sales = { status: 200, body: { ok: true, sold: { parcels, leftOut: [], kept: {} } } }; };
const box = (name: string) => screen.getByRole('textbox', { name });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const text = () => document.querySelector('[data-after-tax]')!.textContent!;
async function typeRate(rate: string, losses = '') {
  await screen.findByRole('button', { name: 'Work it out' });
  fireEvent.change(box('Your tax rate'), { target: { value: rate } });
  if (losses) fireEvent.change(box('Losses from earlier years in A$, if any'), { target: { value: losses } });
  press('Work it out');
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T22:00:00Z') });
  installMemoryStorage();
  forgetPortfolioFrame();
  refresh.mockClear();
  sold(SOLD);
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/portfolio/sold') return new Response(JSON.stringify(sales.body), { status: sales.status });
    return new Response(JSON.stringify({ audPerUsd: 1.52, rateSession: '2026-12-22', indices: { USD: null, AUD: null }, rates: { dates: ['2026-12-22'], audPerUsd: [1.52], source: 'European Central Bank', readOn: '2026-12-22' } }));
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('what you would keep after tax', () => {
  it('works nothing out until a rate is typed, then gives the drawing’s figures', async () => {
    render(<AfterTaxView data={data(HELD)} />);
    expect(screen.getByRole('status').textContent).toContain('Reading today');
    await screen.findByText('Type your tax rate to see how much you would keep.');
    expect(text()).toContain('A$24,000');
    expect(screen.getByRole('img', { name: 'No tax worked out yet' })).toBeTruthy();
    expect(text()).not.toMatch(/Tax, about/);

    await typeRate('32');
    const answer = await screen.findByRole('region', { name: 'Sold today, you keep about' });
    for (const words of ['A$22,784', 'An estimate, not tax advice', 'Tax, about A$1,216', 'Worth today A$24,000']) expect(answer.textContent).toContain(words);
    expect(within(answer).getByRole('img', { name: 'Kept 95 percent, tax 5 percent' })).toBeTruthy();
    const gone = screen.getByRole('region', { name: 'Sold this tax year, 2026-27' });
    for (const words of ['Kept, about A$6,176', 'Tax, about A$224', 'Received A$6,400']) expect(gone.textContent).toContain(words);
    expect(text()).toContain('Tax rule: Australian Taxation Office, updated 18 Dec 2026');
    expect(text()).toContain('Yahoo Finance closes, Tue 22 Dec 2026');
    expect(text()).not.toContain('US$1');
  });

  it('keeps what is typed out of storage, the address and every request', async () => {
    const address = window.location.href;
    render(<AfterTaxView data={data(HELD)} />);
    await typeRate('37.25', '4,321');
    await screen.findByRole('region', { name: 'Sold today, you keep about' });
    expect(text()).toContain('37.25%');
    expect(text()).toContain('A$4,321');
    expect(window.location.href).toBe(address);
    const stored = [localStorage, sessionStorage].flatMap((store) => Array.from({ length: store.length }, (_, at) => `${store.key(at)} ${store.getItem(store.key(at)!)}`));
    expect(`${JSON.stringify(vi.mocked(fetch).mock.calls)} ${stored.join(' ')} ${document.cookie}`).not.toMatch(/37\.25|4,?321/);
    press('Change your tax rate');
    // Without a name a box is never put in an address by the browser itself.
    expect(document.querySelectorAll('input[name]').length).toBe(0);
    expect((box('Your tax rate') as HTMLInputElement).value).toBe('37.25');
  });

  it('is typed again on the next visit', async () => {
    const { unmount } = render(<AfterTaxView data={data(HELD)} />);
    await typeRate('32');
    unmount();
    render(<AfterTaxView data={data(HELD)} />);
    await screen.findByRole('button', { name: 'Work it out' });
    expect((box('Your tax rate') as HTMLInputElement).value).toBe('');
  });

  it('says what to type when it is not a rate or an amount', async () => {
    render(<AfterTaxView data={data(HELD)} />);
    await typeRate('320', 'lots');
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      expect.stringContaining('Type a number from 0 to 100.'), expect.stringContaining('Type an amount, A$0 or more.'),
    ]);
    expect(screen.queryByRole('region', { name: 'Sold today, you keep about' })).toBeNull();
  });

  it('opens how it is worked out, what it leaves out and the rules, and comes back with the rate kept', async () => {
    render(<AfterTaxView data={data(HELD)} />);
    await typeRate('32');
    press('How the tax is worked out');
    expect(text()).toContain('A$1,440 less A$224 on shares already sold is A$1,216.');
    expect(screen.getByRole('columnheader', { name: 'With all' })).toBeTruthy();
    press('Back');
    press('What this leaves out');
    expect(text()).toContain('It uses one tax rate, yours.');
    press('The shares and the sums');
    expect(text()).toContain('the tax office may not allow that loss');
    expect(screen.getByRole('link', { name: 'Australian Taxation Office, on wash sales' }).getAttribute('href')).toMatch(/^https:\/\/www\.ato\.gov\.au\//);
    press('Back');
    press('The rules');
    expect(text()).toContain('"Capital gains tax reform", updated 18 Dec 2026');
    press('Back');
    expect(text()).toContain('A$22,784');
  });

  it('gives a loss as what it takes off the tax, never as more kept', async () => {
    sold([sale('WES.AX', '2026-08-03', '2026-09-01', 1000, 2000)]);
    render(<AfterTaxView data={data([holding('BHP.AX', 110, 90, '2026-08-03')])} />);
    await typeRate('32');
    const answer = await screen.findByRole('region', { name: 'Sold today, you keep about' });
    for (const words of ['A$9,000', 'Tax, about A$0', 'Would take about A$320 off this year\'s tax', 'A$1,000 of losses left', 'the tax office may not allow that loss']) expect(answer.textContent).toContain(words);
    expect(text()).not.toMatch(/you should|wait|hold on|sell now/i);
  });

  it('names what is not counted', async () => {
    render(<AfterTaxView data={data([...HELD, holding('NAB.AX', 30, 35, null)])} />);
    await typeRate('32');
    expect(screen.getByRole('region', { name: 'Not counted' }).textContent).toContain('NABNo purchase date');
    expect(text()).toContain('Worth today A$24,000');
  });
});

describe('with no answer to give', () => {
  it('no shares and no sales', async () => {
    sold([]);
    render(<AfterTaxView data={data([])} />);
    expect(await screen.findByText('No shares to work out yet')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('prices that could not be read still leave this year’s sales, and can be tried again', async () => {
    render(<AfterTaxView data={data([holding('BHP.AX', 100, NaN, '2024-02-01', { marketValue: NaN })])} />);
    expect(await screen.findByText("Today's prices could not be read")).toBeTruthy();
    await typeRate('32');
    expect(text()).toContain('Kept, about A$6,176');
    expect(text()).not.toContain('Sold today, you keep about');
    press('Try again');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('a sale left out is named while the sales card gives tax, though the exchange rates did not load', async () => {
    vi.mocked(fetch).mockImplementation(async (url) => (url === '/api/portfolio/sold' ? new Response(JSON.stringify(sales.body)) : new Response('{}', { status: 503 })));
    sold([SOLD[0], { ...sale('NVDA', '2026-07-03', '2026-10-01', 2000, 2600), currency: 'USD' }]);
    render(<AfterTaxView data={data([holding('MSFT', 100, 140, '2024-02-01', { currency: 'USD' })])} />);
    expect(await screen.findByText('The exchange rates could not be read')).toBeTruthy();
    await typeRate('32');
    expect(text()).toContain('Received A$4,800');
    const left = screen.getByRole('region', { name: 'Not counted' }).textContent;
    expect(left).toContain('NVDANo exchange rate for a day it needs, sold 1 Oct 2026');
    // The shares held are what could not be read, and the notice says that.
    expect(left).not.toContain('MSFT');
  });

  it('a sale kept at an average price is named, not taxed, and said beside the answer and the sums', async () => {
    sold([{ ...SOLD[0]!, atAverage: true }]);
    render(<AfterTaxView data={data(HELD)} />);
    await typeRate('32');
    expect(screen.getByRole('region', { name: 'Sold today, you keep about' }).textContent).toContain('A sale kept at an average price is not in this');
    expect(screen.getByRole('region', { name: 'Not counted' }).textContent).toContain('WESKept at an average price');
    // Nothing counted was sold, so the answer and the sums name the year themselves.
    expect(screen.queryByRole('region', { name: /^Sold this tax year/ })).toBeNull();
    expect(text()).toContain('For the tax year 2026-27');
    press('How the tax is worked out');
    expect(text()).toContain('For the tax year 2026-27');
    expect(text()).toContain('12-month discount, 50%');
    expect(text()).toContain('A sale kept at an average price is not in this');
  });

  it('no share that can be counted', async () => {
    sold([]);
    render(<AfterTaxView data={data([holding('NAB.AX', 30, 35, null)])} />);
    expect(await screen.findByText('None of your shares could be counted')).toBeTruthy();
    expect(text()).toContain('No purchase date');
    expect(screen.getByRole('link', { name: 'Open Portfolio' })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('everything sold this year', async () => {
    render(<AfterTaxView data={data([])} />);
    expect(await screen.findByText('You hold no shares now')).toBeTruthy();
    await typeRate('32');
    expect(text()).toContain('Tax, about A$224');
    expect(text()).toContain('An estimate, not tax advice');
  });

  it('sales that could not be read are said, never taken as none', async () => {
    sales = { status: 503, body: { ok: false } };
    render(<AfterTaxView data={data([])} />);
    expect(await screen.findByText('Your saved sales could not be read')).toBeTruthy();
    cleanup();
    render(<AfterTaxView data={data(HELD)} />);
    await typeRate('32');
    expect(text()).toContain('Your saved sales could not be read, so they are not in this.');
  });

  it('an account that could not be read is not called empty', async () => {
    sold([]);
    render(<AfterTaxView data={data([], { unavailable: true })} />);
    expect(await screen.findByText('Your shares could not be read')).toBeTruthy();
    expect(screen.queryByText('No shares to work out yet')).toBeNull();
  });

  it('from 1 July 2027 there are no figures', async () => {
    vi.setSystemTime(new Date('2027-07-01T03:00:00Z'));
    render(<AfterTaxView data={data(HELD)} />);
    expect(await screen.findByText('The tax rule changed on 1 July 2027')).toBeTruthy();
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
    expect(text()).not.toMatch(/A\$/);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
