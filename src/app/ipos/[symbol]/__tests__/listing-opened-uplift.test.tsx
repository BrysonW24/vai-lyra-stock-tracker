// @vitest-environment jsdom
/** An opened listing reads as the mockup draws it: the return since listing, the listing's rows, one way on. */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { aboutWords, calendarReadWords, getIpos } from '@/lib/ipos';
import { localDayIso, writtenDay } from '@/lib/local-day';
import { listingOf } from '@/lib/price-as-of';

const lookup = vi.fn();
vi.mock('@/lib/ipos-live', () => ({ getIpoBySymbolLive: () => lookup() }));
type Held = { symbol: string; companyName: string; close: number; lastUpdated: string; priceDay?: string; priceFinal?: boolean };
const signals: Held[] = [];
const tickers: { symbol: string; exchange: string }[] = [];
// What else the scan's read says: that it failed, or which names it has retired.
const read: { unavailable?: boolean; retiredSymbols?: string[]; latestRun?: { finishedAt: string; unscored: { tooLittleData: string[]; other: string[] } } } = {};
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals, tickers, ...read }) }));
// The names retired by hand, which the ticker page asks about too.
const retiredByHand: string[] = [];
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async (symbol: string) => retiredByHand.includes(symbol.toUpperCase()) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not found'); }, useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos/X' }));

import IpoDetailPage from '@/app/ipos/[symbol]/page';

afterEach(cleanup);

const open = async (patch: Record<string, unknown>, source: 'live' | 'sample' = 'live') => {
  const ipo = { ...getIpos()[0]!, ...patch };
  lookup.mockResolvedValue({ ipo, source });
  render(await IpoDetailPage({ params: Promise.resolve({ symbol: ipo.symbol }) }));
  return ipo;
};

describe('/ipos/[symbol]', () => {
  it('leads with the return since listing and lists the listing, with a way on to the ticker the scan carries', async () => {
    // The way on is drawn only for a name the scan carries, so this listing is in the scan.
    const first = getIpos()[0]!;
    signals.push({ symbol: first.symbol, companyName: first.companyName, close: 10, lastUpdated: '2026-06-01T20:00:00Z' });
    try {
      const ipo = await open({ returnSinceIpoPct: 41, status: 'recent' });
      expect(screen.getByText('Since listing')).toBeTruthy();
      expect(screen.getAllByText('+41.0%').length).toBeGreaterThan(0);
      for (const row of ['Raised', 'Value at listing', 'Revenue growth', 'Profit', 'Exchange']) expect(screen.getAllByText(row).length).toBeGreaterThan(0);
      expect(screen.getByRole('link', { name: `Open ${ipo.symbol}` }).getAttribute('href')).toBe(`/tickers/${ipo.symbol}`);
    } finally {
      signals.length = 0;
    }
  });

  const SPAC = 'This is a SPAC unit, a blank-cheque shell that raised money to buy a company later.';

  it('says an opened SPAC unit is a blank-cheque shell, by its name or by its unit ticker', async () => {
    await open({ companyName: 'Helix Acquisition Corp II' });
    expect(screen.getByText(SPAC)).toBeTruthy();
    cleanup();
    // The calendar's own unit rows: a ticker ending in U, no group, and no value or raise.
    await open({ symbol: 'HLXU', companyName: 'Helix Two', category: 'uncategorised', valuationUsdM: Number.NaN, proceedsUsdM: Number.NaN });
    expect(screen.getByText(SPAC)).toBeTruthy();
  });

  it('does not call a company a SPAC unit', async () => {
    await open({});
    expect(screen.queryByText(SPAC)).toBeNull();
    expect(document.body.textContent).not.toMatch(/blank-cheque/);
  });

  it('has no empty lead figure: with no return the page does not say Since listing', async () => {
    await open({ returnSinceIpoPct: undefined });
    expect(screen.queryByText('Since listing')).toBeNull();
    expect(screen.queryByText('Not tracked yet')).toBeNull();
  });

  it('keeps the financials and the model scenario it had, one tap deeper', async () => {
    await open({});
    expect(screen.getByText('Financials, last 12 months')).toBeTruthy();
    expect(screen.getByText(/Price band/)).toBeTruthy();
  });

  it('says the figures are examples on a sample record', async () => {
    await open({}, 'sample');
    expect(document.body.textContent).toContain('Figures are examples');
  });

  const live = { status: 'recent', ipoDate: '2026-07-31', valuationUsdM: Number.NaN, proceedsUsdM: Number.NaN, sharesOfferedM: Number.NaN, offerPrice: Number.NaN, offerPriceHigh: undefined, currentPrice: undefined, firstDayClosePct: undefined, revenueGrowthPct: undefined, returnSinceIpoPct: undefined, netIncomeUsdM: undefined, profitable: null, exchange: '-', modelEstimate: undefined };

  it('leaves out every row it has no figure for, and leads with the listing when there is no return', async () => {
    await open({ ...live });
    expect(screen.queryByText('Since listing')).toBeNull();
    expect(screen.queryByText('The listing')).toBeNull();
    for (const row of ['Raised', 'Value at listing', 'Shares offered', 'Profit', 'Exchange', 'First-day close']) expect(screen.queryByText(row)).toBeNull();
    expect(document.body.textContent).not.toMatch(/-M\b|Not yet/);
  });

  it('does not call an unmeasured company not yet profitable: its profit is left out', async () => {
    await open({ ...live });
    expect(screen.queryByText('Profit')).toBeNull();
    expect(screen.queryByText('Not yet')).toBeNull();
    expect(document.body.textContent).not.toMatch(/Not yet/);
  });

  it('reads Expected, not Listed, for an upcoming listing, and writes the day out', async () => {
    await open({ ...live, status: 'upcoming', ipoDate: '2999-07-31' });
    expect(document.body.textContent).toContain('Expected 31 Jul 2999');
    expect(document.body.textContent).not.toContain('Listed 31 Jul 2999');
  });

  it('writes a listed day as 31 Jul 2026', async () => {
    await open({ ...live });
    expect(document.body.textContent).toContain('Listed 31 Jul 2026');
    expect(document.body.textContent).not.toContain('2026-07-31');
  });

  // The most recent weekday before today on the listing's own clock, the one the page reads its close on, so the
  // stored close is never stale whenever this runs. Counted in UTC it was two sessions old for an .AX name between
  // midnight and 11am in Sydney; counted in New York it was two old for a London name from midnight in London.
  const lastWeekday = (symbol: string) => {
    const day = new Date(`${localDayIso(new Date(), listingOf(symbol).zone)}T12:00:00Z`);
    do { day.setUTCDate(day.getUTCDate() - 1); } while ([0, 6].includes(day.getUTCDay()));
    return day.toISOString().slice(0, 10);
  };
  const close = (patch: Partial<Held> = {}): Held => {
    const symbol = patch.symbol ?? 'ZZZ';
    const day = lastWeekday(symbol);
    return { symbol, companyName: 'Zed Corp', close: 12.5, lastUpdated: `${day}T21:00:00Z`, priceDay: day, priceFinal: true, ...patch };
  };
  const reset = () => { signals.length = 0; tickers.length = 0; };

  it('shows the stored close with its own day and currency, and no invented return', async () => {
    signals.push(close()); tickers.push({ symbol: 'ZZZ', exchange: 'NASDAQ' });
    await open({ ...live, symbol: 'ZZZ', exchange: 'NASDAQ' });
    // The close is Yahoo's: the page's own source line is for the listing.
    expect(screen.getByText(/^Last close, .+ · Yahoo Finance$/)).toBeTruthy();
    expect(screen.getByText('US$12.50')).toBeTruthy();
    expect(screen.queryByText('Since listing')).toBeNull();
    reset();
  });

  it('leaves the close out until that session has closed', async () => {
    signals.push(close({ priceFinal: false })); tickers.push({ symbol: 'ZZZ', exchange: 'NASDAQ' });
    await open({ ...live, symbol: 'ZZZ', exchange: 'NASDAQ' });
    expect(screen.queryByText(/^Last close/)).toBeNull();
    reset();
  });

  it('leaves the close out when the ticker is another company (a reused ticker)', async () => {
    signals.push(close({ companyName: 'Other Holdings' })); tickers.push({ symbol: 'ZZZ', exchange: 'NYSE' });
    await open({ ...live, symbol: 'ZZZ', exchange: 'NASDAQ', companyName: 'Zed Corp' });
    expect(screen.queryByText(/^Last close/)).toBeNull();
    reset();
  });

  it('matches by company name when the exchange is not known, and quotes an .AX name in A$', async () => {
    signals.push(close({ symbol: 'ZZZ.AX' }));
    await open({ ...live, symbol: 'ZZZ.AX', exchange: '-', companyName: 'Zed Corp' });
    expect(screen.getByText('A$12.50')).toBeTruthy();
    reset();
  });

  it('uses the quote\'s own currency for a listing outside the US and ASX', async () => {
    signals.push({ ...close({ symbol: 'ZZZ.L' }), currency: 'GBP' } as Held);
    await open({ ...live, symbol: 'ZZZ.L', exchange: 'LSE', companyName: 'Zed Corp' });
    expect(screen.getByText('GBP 12.50')).toBeTruthy();
    expect(document.body.textContent).not.toContain('US$12.50');
    reset();
  });

  // Main was red on 24 Dec 2026 from 1:36am London: New York was still on the 23rd, so a close dated by New York's
  // day was two London sessions old and the page rightly left it out. The hour is set here so it is tried every run.
  it.each([
    ['1:36am in London, with New York still on the day before', '2026-12-24T01:36:00Z'],
    ['2pm in London', '2026-12-23T14:00:00Z'],
    ['11pm in London on a Sunday', '2026-12-20T23:00:00Z'],
  ])('shows a London close at %s', async (_when, instant) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(instant));
    try {
      signals.push({ ...close({ symbol: 'ZZZ.L' }), currency: 'GBP' } as Held);
      await open({ ...live, symbol: 'ZZZ.L', exchange: 'LSE', companyName: 'Zed Corp' });
      expect(screen.getByText(/^Last close, /)).toBeTruthy();
      expect(screen.getByText('GBP 12.50')).toBeTruthy();
    } finally {
      vi.useRealTimers();
      reset();
    }
  });

  it('leaves the close out when the exchange is unknown and the quote names no currency', async () => {
    signals.push(close({ symbol: 'ZZZ.TO' })); 
    await open({ ...live, symbol: 'ZZZ.TO', exchange: 'TSX', companyName: 'Zed Corp' });
    expect(screen.queryByText(/^Last close/)).toBeNull();
    reset();
    signals.push(close()); tickers.push({ symbol: 'ZZZ', exchange: 'XYZ' });
    await open({ ...live, symbol: 'ZZZ', exchange: 'XYZ', companyName: 'Zed Corp' });
    expect(screen.queryByText(/^Last close/)).toBeNull();
    reset();
  });

  it('shows the status the calendar gives, not the stored one', async () => {
    await open({ ...live, status: 'upcoming', ipoDate: '2020-01-02' });
    // A past date alone is not a listing: it reads "not confirmed", never "recent" or "Listed".
    expect(screen.getByText('Expected 2 Jan 2020, not confirmed')).toBeTruthy();
    expect(document.body.textContent).not.toContain('Listed 2 Jan 2020');
    expect(screen.queryByText('recent')).toBeNull();
    expect(screen.queryByText('upcoming')).toBeNull();
  });
});

/** Font size in px on a phone, from the size classes an element carries (as ipos-phone reads the list). */
const SIZES: Record<string, number> = { xs: 12, sm: 13.125, base: 15, lg: 16.875, xl: 18.75, '2xl': 22.5 };
const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
function phoneSize(el: Element): number | null {
  for (const cls of classesOf(el)) {
    const px = cls.match(/^text-\[(\d+(?:\.\d+)?)px\]$/);
    if (px) return Number(px[1]);
    const named = cls.match(/^text-(xs|sm|base|lg|xl|2xl)$/);
    if (named) return SIZES[named[1]];
  }
  return null;
}
function textUnder12(root: Element): string[] {
  const small: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    const words = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent?.trim() ?? '').join(' ').trim();
    if (!words) continue;
    let size: number | null = null;
    for (let at: Element | null = el; at && size === null; at = at.parentElement) size = phoneSize(at);
    if (size !== null && size < 12) small.push(`${words} (${size}px)`);
  }
  return small;
}

describe('/ipos/[symbol] as explore-ipos.html draws "A listing opened"', () => {
  // A live record with no figures at all, as Production's calendar rows are today.
  const bare = { status: 'recent', valuationUsdM: Number.NaN, proceedsUsdM: Number.NaN, sharesOfferedM: Number.NaN, offerPrice: Number.NaN, offerPriceHigh: undefined, currentPrice: undefined, firstDayClosePct: undefined, revenueTtmUsdM: undefined, revenueGrowthPct: undefined, grossMarginPct: undefined, returnSinceIpoPct: undefined, netIncomeUsdM: undefined, profitable: null, employees: undefined, exchange: '-', modelEstimate: undefined };

  it('heads with the ticker, then the company and its sector, with no status tags and a way back', async () => {
    const ipo = await open({ returnSinceIpoPct: 41, status: 'recent', category: 'software', description: 'Makes design software.' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(ipo.symbol);
    expect(screen.getByText(`${ipo.companyName} · Software`)).toBeTruthy();
    expect(screen.getAllByText(ipo.companyName, { exact: false })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(screen.queryByText('recent')).toBeNull();
    expect(document.body.textContent).not.toContain(`${ipo.symbol} · `);
    cleanup();
    const plain = await open({ category: 'uncategorised' });
    expect(screen.getByText(plain.companyName)).toBeTruthy();
    expect(document.body.textContent).not.toContain('Not categorised');
  });

  it('puts the prices in the figure, the rest in the listing rows, then one Open for a name the scan carries and the source line', async () => {
    // Open is drawn only for a name the scan carries, so this listing's ticker is in the scan.
    signals.push({ symbol: getIpos()[0]!.symbol, companyName: 'In the scan', close: 10, lastUpdated: '2026-06-01T20:00:00Z' });
    try {
      const ipo = await open({ returnSinceIpoPct: 41, status: 'recent', currentPrice: 46.53, offerPrice: 33, offerPriceHigh: undefined, proceedsUsdM: 1200, valuationUsdM: 19300, revenueGrowthPct: 46 });
      const figure = screen.getByRole('region', { name: 'Since listing' });
      expect(figure.textContent).toContain('US$46.53 now');
      expect(figure.textContent).toContain(`Listed ${writtenDay(ipo.ipoDate)} at US$33`);
      const card = screen.getByRole('region', { name: 'The listing' });
      expect(card.textContent).not.toContain('Offer price');
      expect(card.textContent).not.toContain('Current price');
      expect(within(card).getByText('US$1.2B')).toBeTruthy();
      expect(within(card).getByText('US$19.3B')).toBeTruthy();
      expect(within(card).getByText('46% a year')).toBeTruthy();
      const opens = screen.getAllByRole('link').filter((a) => /^Open /.test(a.textContent ?? ''));
      expect(opens.map((a) => a.getAttribute('href'))).toEqual([`/tickers/${ipo.symbol}`]);
      expect(screen.getByRole('link', { name: 'How it works' }).closest('p')?.textContent).toMatch(/^Finnhub IPO calendar/);
    } finally {
      signals.length = 0;
    }
  });

  // Row 579, moved here with the opened listing from the sheet it used to open in.
  it('links the stored Source on a live listing, and never on a sample one', async () => {
    const stored = { source: { name: 'Finnhub', url: 'https://finnhub.io/e/1', readAt: '2026-12-10T02:00:00Z' } };
    await open(stored);
    expect(document.querySelector('a[data-source-link="link"]')?.getAttribute('href')).toBe('https://finnhub.io/e/1');
    cleanup();
    await open(stored, 'sample');
    expect(document.querySelector('[data-source-link]')).toBeNull();
  });

  it('keeps the rest one tap deeper, a closed row each, and leaves out what it has nothing for', async () => {
    await open({ description: 'Makes chips.', revenueTtmUsdM: 310, revenueGrowthPct: 130, grossMarginPct: 62, products: ['A chip'], notableProjects: [], keyPeople: [] });
    const more = screen.getByRole('region', { name: 'More about the listing' });
    expect([...more.querySelectorAll('summary')].map((row) => row.textContent)).toEqual(['About the company', 'Financials, last 12 months', 'Price band', 'Products']);
    for (const row of more.querySelectorAll('details')) expect((row as HTMLDetailsElement).open).toBe(false);
    cleanup();
    await open({ ...bare });
    expect(screen.queryByText('Financials, last 12 months')).toBeNull();
    expect(document.body.textContent).not.toContain('n/a');
  });

  it('says the calendar could not be read when the read failed, never that the listing does not exist', async () => {
    lookup.mockResolvedValue({ source: 'unavailable' });
    render(await IpoDetailPage({ params: Promise.resolve({ symbol: 'helx' }) }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('HELX');
    // The kit keeps a sentence's last words on one line with a non-breaking space; read it as plain spaces.
    const notice = screen.getByRole('alert').textContent!.replace(/\s+/g, ' ');
    expect(notice).toContain('Data unavailable');
    expect(notice).toContain('Lyra could not read the IPO calendar.');
    expect(notice).toContain('Nothing is shown in its place.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    // Nothing stands in for the listing: no sample, no figures, no way on to a ticker Lyra could not confirm.
    expect(document.body.textContent).not.toMatch(/example|Since listing|The listing/i);
    expect(screen.queryByRole('link', { name: /^Open / })).toBeNull();
  });

  it('is not found only when the read worked and the calendar has no such listing', async () => {
    lookup.mockResolvedValue(undefined);
    await expect(IpoDetailPage({ params: Promise.resolve({ symbol: 'NOSUCH' }) })).rejects.toThrow('not found');
  });

  it('shows About the company only when the description says more than the company name', async () => {
    // The calendar's own rows store the company name as the description.
    await open({ ...bare, companyName: 'Zed Corp', description: 'Zed Corp' });
    expect(screen.queryByText('About the company')).toBeNull();
    cleanup();
    await open({ ...bare, companyName: 'Zed Corp', description: 'ZED CORP.' });
    expect(screen.queryByText('About the company')).toBeNull();
    cleanup();
    await open({ ...bare, companyName: 'Zed Corp', description: 'Zed Corp makes chips for cars.' });
    expect(within(screen.getByRole('region', { name: 'More about the listing' })).getByText('Zed Corp makes chips for cars.')).toBeTruthy();
    expect(aboutWords({ companyName: 'Zed Corp', description: '' })).toBeNull();
    expect(aboutWords({ companyName: 'Zed Holdings plc', description: 'Zed' })).toBeNull();
  });

  it('shows the Price band row only when there is a band to show', async () => {
    await open({ modelEstimate: undefined });
    expect(screen.queryByText('Price band')).toBeNull();
    expect(document.body.textContent).not.toMatch(/bear, base or bull/);
    cleanup();
    await open({});
    expect(screen.getByText('Price band')).toBeTruthy();
    expect(screen.getByTestId('band-words')).toBeTruthy();
  });

  it('has no empty card when a live listing has nothing more to show', async () => {
    await open({ ...bare, description: '', products: [], notableProjects: [], keyPeople: [] });
    expect(screen.queryByRole('region', { name: 'More about the listing' })).toBeNull();
    expect(document.querySelectorAll('details')).toHaveLength(0);
  });

  it('ends a live listing on one source line, as the list writes it, with the stored record one tap deeper', async () => {
    // Midday UTC, so the day is the 15th in every zone this can run in.
    await open({ source: { name: 'Finnhub', url: 'https://finnhub.io/docs/api/ipo-calendar', readAt: '2026-06-15T12:00:00Z' } });
    const lines = [...document.querySelectorAll('p')].filter((p) => /^Finnhub IPO calendar/.test(p.textContent ?? ''));
    expect(lines).toHaveLength(1);
    expect(lines[0]!.textContent).toMatch(/^Finnhub IPO calendar, read 15 Jun( 2026)? · How it works$/);
    const record = document.querySelector('a[data-source-link="link"]')!;
    expect(record.getAttribute('href')).toBe('https://finnhub.io/docs/api/ipo-calendar');
    const row = record.closest('details') as HTMLDetailsElement;
    expect(row.querySelector('summary')?.textContent).toBe('Source record');
    expect(row.open).toBe(false);
    expect(screen.getByRole('region', { name: 'More about the listing' }).contains(row)).toBe(true);
    row.open = true;
    expect(textUnder12(document.body)).toEqual([]);
  });

  it('writes the read day with the year only when it is not this year, in the zone it is given', () => {
    const now = new Date('2026-12-21T03:00:00Z');
    expect(calendarReadWords('2026-12-13T02:00:00Z', 'Australia/Sydney', now)).toBe('Finnhub IPO calendar, read 13 Dec');
    expect(calendarReadWords('2026-12-13T02:00:00Z', 'America/New_York', now)).toBe('Finnhub IPO calendar, read 12 Dec');
    expect(calendarReadWords('2025-12-13T02:00:00Z', 'Australia/Sydney', now)).toBe('Finnhub IPO calendar, read 13 Dec 2025');
    expect(calendarReadWords(null, 'Australia/Sydney', now)).toBe('Finnhub IPO calendar');
    expect(calendarReadWords('not a date', 'Australia/Sydney', now)).toBe('Finnhub IPO calendar');
  });

  it('has no text under 12px and nothing cut short, closed or open', async () => {
    await open({ returnSinceIpoPct: 41, status: 'recent' });
    for (const row of document.body.querySelectorAll('details')) (row as HTMLDetailsElement).open = true;
    expect(textUnder12(document.body)).toEqual([]);
    expect([...document.body.querySelectorAll('*')].filter((el) => classesOf(el).some((cls) => cls === 'truncate' || /^line-clamp-\d$/.test(cls)))).toEqual([]);
  });
});

describe('/ipos/[symbol] offers the ticker page only for a name Lyra covers', () => {
  const notCovered = (symbol: string) => `Lyra does not scan ${symbol} yet, so it has no score to open.`;
  const scanned = (symbol: string): Held => ({ symbol, companyName: 'Any Company', close: 10, lastUpdated: '2026-06-01T20:00:00Z' });
  const reset = () => {
    signals.length = 0;
    tickers.length = 0;
    retiredByHand.length = 0;
    delete read.unavailable;
    delete read.retiredSymbols;
    delete read.latestRun;
  };
  beforeEach(reset);
  afterEach(reset);
  const way = (symbol: string) => screen.queryByRole('link', { name: `Open ${symbol}` });

  it('draws Open <ticker> for a listing the scan carries, and says nothing about the scan', async () => {
    signals.push(scanned('CVRD'));
    await open({ symbol: 'CVRD', companyName: 'Covered Systems' });
    expect(way('CVRD')?.getAttribute('href')).toBe('/tickers/CVRD');
    expect(document.body.textContent).not.toMatch(/does not scan|cannot say/);
  });

  it('draws no button for a listing the scan does not carry, and says so in its place', async () => {
    // Another name is in the scan; this one is not.
    signals.push(scanned('CVRD'));
    await open({ symbol: 'EACU', companyName: 'Example Acquisition Corp' });
    expect(way('EACU')).toBeNull();
    expect(document.body.querySelector('a[href^="/tickers/"]')).toBeNull();
    expect(screen.getByText(notCovered('EACU'))).toBeTruthy();
  });

  it('says the last scan had too little data for a score, with the day, for a new listing it read', async () => {
    read.latestRun = { finishedAt: '2026-12-23T20:05:00Z', unscored: { tooLittleData: ['EACU'], other: [] } };
    await open({ symbol: 'EACU', companyName: 'Example Acquisition Corp' });
    expect(way('EACU')).toBeNull();
    expect(screen.getByText('Lyra scanned EACU on Thu 24 Dec, but there was not enough data for a score.')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/does not scan/);
  });

  it('draws no button for a ticker Lyra has retired, by the scan read or by hand', async () => {
    signals.push(scanned('RTRD'));
    read.retiredSymbols = ['RTRD'];
    await open({ symbol: 'RTRD', companyName: 'Retired Holdings' });
    expect(way('RTRD')).toBeNull();
    expect(screen.getByText(notCovered('RTRD'))).toBeTruthy();
    cleanup();
    reset();
    signals.push(scanned('HAND'));
    retiredByHand.push('HAND');
    await open({ symbol: 'HAND', companyName: 'Hand Holdings' });
    expect(way('HAND')).toBeNull();
    expect(screen.getByText(notCovered('HAND'))).toBeTruthy();
  });

  it('claims neither when the scan could not be read', async () => {
    read.unavailable = true;
    await open({ symbol: 'EACU', companyName: 'Example Acquisition Corp' });
    expect(way('EACU')).toBeNull();
    expect(document.body.textContent).not.toMatch(/does not scan/);
    expect(screen.getByText('Data unavailable: Lyra could not read its scan, so it cannot say whether it scans EACU.')).toBeTruthy();
  });
});
