// @vitest-environment jsdom
/**
 * The "What is new" card as ticker-v3.html draws it (frame 1f), for a made-up company. The rows are made in
 * what-is-new.ts and tested there; this checks what the card draws from them, and the read behind it.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SourcedSourceLine } from '@/components/tickers/SourcedSourceLine';
import { HowItIsDoing } from '@/components/tickers/HowItIsDoing';
import { WhatIsNew, WhatIsNewCard } from '@/components/tickers/WhatIsNew';
import { whatIsNew, type NewReason } from '@/components/tickers/what-is-new';

const mocks = vi.hoisted(() => ({ read: vi.fn(), client: vi.fn(), quarters: vi.fn(), index: vi.fn(), later: vi.fn(), closes: vi.fn(), events: vi.fn(), filed: vi.fn() }));
vi.mock('@/lib/market/daily-closes', () => ({ readDailyCloses: mocks.closes }));
// The candles have their own tests, in candles-card.test.tsx: here their read did not come back, so nothing leaves the machine.
vi.mock('@/lib/market/day-bars', () => ({ readDayBars: async () => ({ status: 'unread' }) }));
vi.mock('@/lib/ingestion/sourced-reasons', () => ({ readSourcedReasons: mocks.read }));
vi.mock('@/components/tickers/read-events', () => ({ readEvents: mocks.events, eventsNow: mocks.events }));
vi.mock('next/server', () => ({ after: mocks.later }));
vi.mock('@/lib/sec/read', () => ({ keptQuarters: mocks.quarters, quartersAreDue: () => false, refreshQuarters: vi.fn() }));
vi.mock('@/lib/sec/filings-live', () => ({ keptFilingIndex: mocks.index, keptFilingsOf: mocks.filed }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: mocks.client }));

const BUY: NewReason = { kind: 'insider_buy', symbol: 'NWR', role: 'officer', date: '2026-12-10', dateIs: 'traded', valueUsd: 1_000_000, shares: 5400, sourceUrl: 'https://www.sec.gov/Archives/edgar/data/1/form4.xml', readAt: '2026-12-11T02:00:00Z' };
const AWARD: NewReason = { kind: 'gov_award', symbol: 'NWR', agency: 'Department of Defense', date: '2026-09-11', amountUsd: 48_000_000, sourceUrl: 'https://www.usaspending.gov/award/CONT_AWD_1', readAt: '2026-12-11T02:00:00Z' };
const NO_AMOUNT: NewReason = { kind: 'gov_award', symbol: 'NWR', agency: 'Department of Energy', date: '2026-10-02', sourceUrl: 'https://www.usaspending.gov/award/CONT_AWD_2', readAt: '2026-12-11T02:00:00Z' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.client.mockResolvedValue({ from: () => ({}) });
  mocks.quarters.mockResolvedValue(null);
  mocks.index.mockResolvedValue(null);
  mocks.filed.mockResolvedValue(null);
  mocks.closes.mockResolvedValue(null);
  mocks.events.mockResolvedValue({ items: [], failed: [], cut: false });
});
afterEach(cleanup);

describe('What is new, as drawn', () => {
  it('lists the newest first: what happened, its kind and day, and the amount at the end', () => {
    render(<WhatIsNewCard items={whatIsNew([AWARD, BUY, NO_AMOUNT])} />);
    const box = screen.getByTestId('ticker-what-is-new');
    expect(within(box).getByRole('heading', { name: 'What is new' })).toBeTruthy();
    const rows = within(box).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'An officer bought sharesInsider · 10 DecUS$1.0m',
      'Department of EnergyContract · 2 Oct',
      'Department of DefenseContract · 11 SepUS$48m so far, read 11 Dec',
    ]);
  });

  it('a contract says what was bought, in the words of its record', () => {
    render(<WhatIsNewCard items={whatIsNew([{ ...AWARD, purpose: 'Warehouse robots' }])} />);
    expect(within(screen.getByTestId('ticker-what-is-new')).getByRole('listitem').textContent).toBe('Warehouse robotsContract · Department of Defense · 11\u00a0SepUS$48m so far, read 11 Dec');
  });

  it('cuts no word of either line, with or without numbered dots', () => {
    const items = whatIsNew([{ ...AWARD, purpose: 'Support the U.S. citizenship and immigration services\' (USCIS) office of information technology (OIT) office of the chief technology officer...' }]);
    for (const numbers of [{}, { [items[0]!.id]: 1 }]) {
      const { container, unmount } = render(<WhatIsNewCard items={items} numbers={numbers} />);
      expect(container.querySelector('li')!.innerHTML).not.toMatch(/line-clamp|truncate/);
      unmount();
    }
  });

  it('a contract with no amount has no figure and no "so far": never a zero', () => {
    render(<WhatIsNewCard items={whatIsNew([NO_AMOUNT])} />);
    const row = within(screen.getByTestId('ticker-what-is-new')).getByRole('listitem');
    expect(row.textContent).not.toContain('US$');
    expect(row.textContent).not.toContain('so far');
  });

  it('each row opens the filing or the award on its source\'s own site, in a new tab', () => {
    render(<WhatIsNewCard items={whatIsNew([BUY, AWARD])} />);
    const links = within(screen.getByTestId('ticker-what-is-new')).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([BUY.sourceUrl, AWARD.sourceUrl]);
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
    }
  });

  it('names no person and says nothing about the price', () => {
    render(<WhatIsNewCard items={whatIsNew([BUY, AWARD])} />);
    const words = screen.getByTestId('ticker-what-is-new').textContent ?? '';
    expect(words).not.toMatch(/because|after the|sent the|worth/i);
  });

  it('with nothing to show the card is left out', () => {
    const { container } = render(<WhatIsNewCard items={[]} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('the read behind the card', () => {
  it('asks once for this one name and draws what comes back', async () => {
    mocks.read.mockResolvedValue({ NWR: [BUY, AWARD] });
    render(await WhatIsNew({ symbol: 'NWR' }));
    expect(mocks.read).toHaveBeenCalledExactlyOnceWith(expect.anything(), ['NWR'], { perName: 5, eachKind: true });
    expect(within(screen.getByTestId('ticker-what-is-new')).getAllByRole('listitem')).toHaveLength(2);
  });

  it('a name with nothing stored, a read that throws and a missing database all leave the card out', async () => {
    mocks.read.mockResolvedValue({});
    expect(render(await WhatIsNew({ symbol: 'NWR' })).container.innerHTML).toBe('');
    mocks.read.mockRejectedValue(new Error('read failed'));
    expect(render(await WhatIsNew({ symbol: 'NWR' })).container.innerHTML).toBe('');
    mocks.client.mockRejectedValue(new Error('no database'));
    mocks.read.mockResolvedValue({});
    expect(render(await WhatIsNew({ symbol: 'NWR' })).container.innerHTML).toBe('');
    expect(mocks.read).toHaveBeenLastCalledWith(null, ['NWR'], { perName: 5, eachKind: true });
  });
});

describe('deals and funding, from the filings kept', () => {
  const filing = (filed: string, covers: string) => ({ form: '8-K', filed, covers, url: `https://www.sec.gov/Archives/edgar/data/1/${filed}.htm` });
  const kept = (...filings: ReturnType<typeof filing>[]) => mocks.filed.mockResolvedValue({ readAt: '2026-12-26T00:00:00Z', filings });
  const draw = async (symbol = 'NWR') => render(await WhatIsNew({ symbol }));

  it('joins the other rows by its day, opens the filing and gives no figure', async () => {
    mocks.read.mockResolvedValue({ NWR: [BUY] });
    kept(filing('2026-12-16', 'Current report: acquisition or sale completed'), filing('2026-12-02', 'Current report: new debt'));
    await draw();
    const rows = within(screen.getByTestId('ticker-what-is-new')).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(['Filed about a dealDeal · 16 Dec', 'An officer bought sharesInsider · 10 DecUS$1.0m', 'Filed about new debtFunding · 2 Dec']);
    expect(document.body.textContent).toContain('Deals and funding: SEC filings in the last 30 days.');
    expect(within(rows[0]!).getByRole('link').getAttribute('href')).toBe('https://www.sec.gov/Archives/edgar/data/1/2026-12-16.htm');
    expect(document.body.textContent).not.toContain('No deal or funding');
  });

  it('says none was found once the filings were read, under the other rows or alone', async () => {
    const none = /No deal or funding found in the SEC filings Lyra reads\.\s*Filed in the last 30 days, read 26 Dec\./;
    kept(filing('2026-12-10', 'Current report: results of operations'));
    mocks.read.mockResolvedValue({ NWR: [BUY] });
    await draw();
    expect(screen.getByTestId('ticker-what-is-new').textContent).toMatch(none);
    cleanup();
    mocks.read.mockResolvedValue({});
    await draw();
    expect(screen.getByTestId('ticker-what-is-new').textContent).toMatch(none);
  });

  it('says Lyra does not read them for a company it does not scan, under its other rows only', async () => {
    mocks.read.mockResolvedValue({ NWR: [BUY] });
    await draw();
    expect(screen.getByTestId('ticker-what-is-new').textContent).toContain("Lyra does not read this company's filings for deals or funding.");
    cleanup();
    mocks.read.mockResolvedValue({});
    expect((await draw()).container.innerHTML).toBe('');
  });

  it('says nothing of them when a scanned company\'s filings were not read, or did not come back', async () => {
    mocks.quarters.mockResolvedValue({ cik: 1, quarters: [], newestEnd: null });
    mocks.read.mockResolvedValue({ NVDA: [BUY] });
    await draw('NVDA');
    expect(document.body.textContent).not.toContain('No deal or funding');
    cleanup();
    mocks.filed.mockRejectedValue(new Error('down'));
    await draw('NVDA');
    expect(within(screen.getByTestId('ticker-what-is-new')).getAllByRole('listitem')).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/funding/);
  });
});

describe('the numbered dots on the line and at the start of the rows', () => {
  const dates: string[] = [];
  for (let at = Date.parse('2025-06-02T00:00:00Z'); at <= Date.parse('2026-12-23T00:00:00Z'); at += 86_400_000) if (![0, 6].includes(new Date(at).getUTCDay())) dates.push(new Date(at).toISOString().slice(0, 10));
  const CLOSES = { dates, closes: dates.map((_, place) => 100 + place), lastDayFinished: true };
  const rowNumbers = () => within(screen.getByTestId('ticker-what-is-new')).getAllByRole('listitem').map((row) => row.querySelector('[data-number-dot]')?.textContent ?? null);

  it('a dot and its row carry one number, and a press says what happened and when', async () => {
    mocks.read.mockResolvedValue({ NWR: [BUY, AWARD, { ...NO_AMOUNT, dateIs: 'started' }] });
    mocks.closes.mockResolvedValue(CLOSES);
    render(<>{await HowItIsDoing({ symbol: 'NWR' })}{await WhatIsNew({ symbol: 'NWR' })}</>);
    const doing = screen.getByRole('region', { name: 'How it is doing' });
    expect(within(doing).getAllByRole('button').map((dot) => dot.getAttribute('aria-label'))).toEqual(['1. Department of Defense contract, 11 Sep · US$48m so far, read 11 Dec', '2. An officer bought shares, 10 Dec · US$1.0m']);
    // Newest first; the contract dated by the day its work starts has a row and no dot.
    expect(rowNumbers()).toEqual(['2', null, '1']);
    expect(screen.getByTestId('ticker-what-is-new').querySelectorAll('[data-no-dot]')).toHaveLength(1);
    expect(within(doing).getByRole('list', { name: 'Lines in the chart' }).textContent).toContain('1Its row under What is new');

    fireEvent.click(within(doing).getByRole('button', { name: /^1\./ }));
    expect(doing.querySelector('[data-pin-label]')!.textContent).toBe('Department of Defense contract11 Sep · US$48m so far, read 11 Dec');
    // A month back the contract is off the line: its dot goes, its words go with it, and the other keeps its number.
    fireEvent.click(within(doing).getByRole('radio', { name: '1M' }));
    expect(within(doing).getAllByRole('button').map((dot) => dot.getAttribute('data-pin-press'))).toEqual(['2']);
    expect(doing.querySelector('[data-pin-label]')).toBeNull();
    expect(within(doing).getByRole('list', { name: 'Lines in the chart' }).textContent).toContain('2Its row under What is new');
  });

  it('daily closes that do not come back leave the rows whole, with no number and no gap', async () => {
    mocks.read.mockResolvedValue({ NWR: [BUY, AWARD] });
    mocks.closes.mockRejectedValue(new Error('made-up outage'));
    render(await WhatIsNew({ symbol: 'NWR' }));
    expect(rowNumbers()).toEqual([null, null]);
    expect(screen.getByTestId('ticker-what-is-new').querySelector('[data-no-dot]')).toBeNull();
  });

  it('a stock with nothing new has no dots and no dot in the legend', async () => {
    mocks.read.mockResolvedValue({});
    mocks.closes.mockResolvedValue(CLOSES);
    render(await HowItIsDoing({ symbol: 'NWR' }));
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText('Its row under What is new')).toBeNull();
  });
});

describe('the latest results among the rows', () => {
  // The last day is counted back from today, so the row is recent whenever this runs.
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const quarter = (periodEnd: string, sales: number, filed: string, accession: string) => ({
    periodStart: periodEnd, periodEnd, fiscalYear: null, fiscalQuarter: null, grossProfit: null, operatingProfit: null, netIncome: null,
    sales: { value: sales, accession, filed, form: '10-Q' },
  });
  const KEPT = {
    readAt: '2026-12-11T02:00:00Z', cik: 1, newestEnd: daysAgo(40),
    quarters: [quarter(daysAgo(405), 338_000_000, daysAgo(370), '0000000001-25-000001'), quarter(daysAgo(40), 412_000_000, daysAgo(5), '0000000001-26-000002')],
  };

  it('joins the stored rows, and the source line names SEC for it', async () => {
    mocks.read.mockResolvedValue({});
    mocks.quarters.mockResolvedValue(KEPT);
    render(await WhatIsNew({ symbol: 'NWR' }));
    expect(within(screen.getByTestId('ticker-what-is-new')).getByRole('listitem').textContent).toMatch(/^Sales up 22% on a year earlierResults to \d+ \w+ · filed \d+ \w+US\$412m$/);
    const line = render(await SourcedSourceLine({ symbol: 'NWR', readAt: null }));
    expect(line.container.textContent!.replace(/\s/g, ' ')).toContain('Filings: SEC');
  });

  it('accounts that cannot be read leave the other rows as they are', async () => {
    mocks.read.mockResolvedValue({ NWR: [BUY] });
    mocks.quarters.mockRejectedValue(new Error('cache down'));
    mocks.index.mockRejectedValue(new Error('cache down'));
    render(await WhatIsNew({ symbol: 'NWR' }));
    expect(within(screen.getByTestId('ticker-what-is-new')).getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('the source line under the page', () => {
  const words = async (readAt: string | null) => render(await SourcedSourceLine({ symbol: 'NWR', readAt })).container.textContent!.replace(/\s/g, ' ');

  it('names the filings and the contracts when the card has their rows, after the prices', async () => {
    mocks.read.mockResolvedValue({ NWR: [BUY, AWARD] });
    expect(await words('2026-12-23T10:41:00Z')).toMatch(/^Prices: Yahoo Finance, read .+ · Filings: SEC · Contracts: USAspending · Research, not advice · How it works$/);
  });

  it('names neither for a name with nothing stored, or when the read does not come back', async () => {
    mocks.read.mockResolvedValue({});
    expect(await words('2026-12-23T10:41:00Z')).not.toMatch(/SEC|USAspending/);
    mocks.read.mockRejectedValue(new Error('read failed'));
    expect(await words('2026-12-23T10:41:00Z')).not.toMatch(/SEC|USAspending/);
  });

  it('with no price read it still names the rows\u2019 own source, and no source of prices', async () => {
    mocks.read.mockResolvedValue({ NWR: [AWARD] });
    expect(await words(null)).toBe('Contracts: USAspending · Research, not advice · How it works');
  });
});

describe('Everything older', () => {
  const OLD: NewReason = { ...AWARD, date: '2024-03-04', sourceUrl: 'https://www.usaspending.gov/award/CONT_AWD_9' };
  const all = (...reasons: NewReason[]) => mocks.events.mockResolvedValue({ items: whatIsNew(reasons), failed: [], cut: false });
  const last = () => within(screen.getByTestId('ticker-what-is-new')).getAllByRole('listitem').at(-1)!;

  it('ends the card and opens the full list when there is something the card does not show', async () => {
    mocks.read.mockResolvedValue({ NWR: [BUY] });
    all(BUY, OLD);
    render(await WhatIsNew({ symbol: 'NWR' }));
    expect(last().textContent).toBe('Everything older');
    const link = within(last()).getByRole('link', { name: 'Everything older' });
    expect(link.getAttribute('href')).toBe('/tickers/NWR/events');
    expect(link.getAttribute('target')).toBeNull();
  });

  it('is not there when the card already shows everything, or the full list did not come back', async () => {
    mocks.read.mockResolvedValue({ NWR: [BUY] });
    all(BUY);
    render(await WhatIsNew({ symbol: 'NWR' }));
    expect(last().textContent).toContain('An officer bought shares');
    cleanup();
    mocks.events.mockRejectedValue(new Error('down'));
    render(await WhatIsNew({ symbol: 'NWR' }));
    expect(last().textContent).toContain('An officer bought shares');
  });

  it('is the card\u2019s one row for a company with older events and nothing new', async () => {
    mocks.read.mockResolvedValue({});
    all(OLD);
    render(await WhatIsNew({ symbol: 'NWR' }));
    expect(within(screen.getByTestId('ticker-what-is-new')).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['Everything older']);
  });

  it('keeps the space of the dots beside the rows that have one', () => {
    const items = whatIsNew([BUY]);
    render(<WhatIsNewCard items={items} numbers={{ [items[0]!.id]: 1 }} olderHref="/tickers/NWR/events" />);
    expect(last().querySelector('[data-no-dot]')).toBeTruthy();
  });
});
