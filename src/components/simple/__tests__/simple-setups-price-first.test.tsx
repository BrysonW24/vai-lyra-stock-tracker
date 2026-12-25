// @vitest-environment jsdom
/**
 * A row of "Ones to watch" on Home, as home-v3.html draws it (the founder's yes, 24 Dec 2026). His words on
 * this card: "every single data point is useful like the stock price or something and the movement not
 * this random score thing", then "I really want to see the list of stocks that are ones to watch, then
 * have the reasons why". So a row reads the name, its price and the day's move, with the reasons under
 * it; a tap on the row opens the stock; and the score is not on Home at all.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData, SignalRow } from '@/types/scanner';
import type { WatchLines } from '@/lib/watch-lines';

// A closed session goes by its weekday for a week and by its date after that, so these days are read soon after.
beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-14T02:00:00Z'), toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(cleanup);

const base = demoDashboardData.signals[0]!;
/** A strong setup with one reason: its volume is twice its usual. */
const strong = (symbol: string, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...base, symbol, companyName: `${symbol} Inc`, score: 91, status: 'strong_setup', sample: false, close: 182.4, priceChange1d: 1.2,
  priceFinal: true, priceDay: '2026-12-11', scoredOn: 'daily', volumeRatio: 2, distanceFromLow: 30, priceVsSma50: -4, ...extra,
});
const account = (signals: SignalRow[]): DashboardData => ({ ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', signals, watchlist: [], portfolio: [] }) as DashboardData;
/** The rows that are names, without the card's last two rows, which open the radar and ask Lyra. */
const names = () => screen.getAllByRole('listitem').filter((row) => !within(row).queryByText(/^(Open radar|Ask about this)$/));

it('reads the price and the move on the day it closed, and no score anywhere on the card', () => {
  const { container } = render(<SimpleSetups data={account([strong('AAA')])} />);
  const [row] = names();
  expect(row?.textContent).toContain('US$182.40');
  expect(row?.textContent).toContain('+1.2% on Friday');
  expect(container.textContent).not.toMatch(/91|Strong|out of 100|score/i);
});

it('says "today" for the move while the session is still open, and shows a fall as a fall', () => {
  render(<SimpleSetups data={account([strong('AAA', { priceFinal: false, scoredDay: '2026-12-10', priceChange1d: -0.4 })])} />);
  expect(names()[0]?.textContent).toContain('-0.4% today');
});

it('says the move was not read, rather than a nought', () => {
  render(<SimpleSetups data={account([strong('AAA', { priceChange1d: Number.NaN })])} />);
  expect(names()[0]?.textContent).toContain('Move not read');
  expect(names()[0]?.textContent).not.toMatch(/0\.0%/);
});

it('names the day of the volume while the session is open, beside a live price', () => {
  render(<SimpleSetups data={account([strong('AAA', { priceFinal: false, scoredDay: '2026-12-10' })])} />);
  expect(names()[0]?.textContent).toContain('Volume 2x usual on Thu');
  expect(names()[0]?.textContent).toContain('today');
});

it('shows the reasons why under the name, each a fact the row holds', () => {
  render(<SimpleSetups data={account([strong('AAA', { volumeRatio: 2, distanceFromLow: 4.2, priceVsSma50: 1.5 })])} />);
  const reasons = [...(names()[0]?.querySelectorAll('[data-reasons] [aria-hidden]') ?? [])].map((tag) => tag.textContent);
  expect(reasons).toEqual(['Volume 2x usual', 'Near its 60-day low', 'Above its 50-day line']);
});

it('gives a screen reader the longer words in place of the chip: the span and the number', () => {
  render(<SimpleSetups data={account([strong('AAA', { volumeRatio: 2, distanceFromLow: 4.2 })])} />);
  const link = within(names()[0]!).getByRole('link', { name: /Volume 2 times its 20-day average/ });
  expect(within(link).getByText('4% above its 60-day low')).toBeTruthy();
  // Heard once: the short words are drawn, not read out.
  expect(screen.queryByRole('link', { name: /Volume 2x usual/ })).toBeNull();
});

it('does not list a name it has no reason for, however high it scores', () => {
  render(<SimpleSetups data={account([strong('WHY'), strong('NONE', { score: 99, volumeRatio: 1 })])} />);
  expect(names().map((row) => within(row).getByRole('link').getAttribute('href'))).toEqual(['/tickers/WHY']);
});

it('opens the stock from anywhere on the row, the reasons included, without loading it ahead', () => {
  render(<SimpleSetups data={account([strong('AAA', { volumeRatio: 3 })])} />);
  const [row] = names();
  const links = within(row!).getAllByRole('link');
  expect(links).toHaveLength(1);
  expect(links[0]?.getAttribute('href')).toBe('/tickers/AAA');
  expect(within(links[0]!).getByText('Volume 3x usual')).toBeTruthy();
  // Nothing on the row opens in place any more: the score and its read are on the stock page.
  expect(within(row!).queryByRole('button')).toBeNull();
});

it('keeps the order by score, highest first, though no row prints it', () => {
  render(<SimpleSetups data={account([strong('LOW', { score: 76 }), strong('TOP', { score: 95 }), strong('MID', { score: 84 })])} />);
  expect(names().map((row) => within(row).getByRole('link').getAttribute('href'))).toEqual(['/tickers/TOP', '/tickers/MID', '/tickers/LOW']);
});

it('ends its names in a row that opens the radar and says how many names Lyra scores, then asks about the first name', () => {
  render(<SimpleSetups data={account([strong('AAA'), strong('BBB'), { ...strong('CCC'), status: 'no_signal', score: 40 }])} />);
  const radar = screen.getByRole('link', { name: /Open radar/ });
  expect(radar.getAttribute('href')).toBe('/radar');
  expect(radar.textContent).toContain('All 3 names Lyra is watching');
  // It comes after the names, and only Ask about this comes after it (ask-next-steps-v3.html, A2).
  const rows = screen.getAllByRole('listitem');
  expect(rows[rows.length - 2]?.contains(radar)).toBe(true);
  expect(rows[rows.length - 1]?.textContent).toContain('Why is AAA on this list?');
});

it('hands Ask the first name\'s own facts, so the answer is the card\'s and not a guess', () => {
  const sent = vi.fn();
  const heard = (event: Event) => sent((event as CustomEvent).detail);
  window.addEventListener('lyra:open-launcher', heard);
  const sourced = { AAA: [{ short: 'US Army contract, US$48m so far', long: 'long', from: 'Award record · 1 Dec' }] };
  render(<SimpleSetups data={account([strong('AAA', { volumeRatio: 2, scoredDay: '2026-12-09' })])} sourced={sourced} lines={{ AAA: [day(1, 10), day(9, 11)] }} />);
  fireEvent.click(screen.getByRole('button', { name: /Why is AAA on this list\?/ }));
  window.removeEventListener('lyra:open-launcher', heard);
  const { facts } = sent.mock.calls[0]![0].ask;
  expect(facts.rows[0]).toEqual({ fact: 'US Army contract, US$48m so far', source: 'Award record · 1 Dec' });
  expect(facts.rows[1]).toEqual({ fact: 'Volume 2 times its 20-day average', source: 'Yahoo Finance daily prices · Wed 9 Dec' });
  expect(facts.risk).toEqual({ fact: 'Already up 10% in 8 days', source: 'Yahoo Finance daily closes to Wed 9 Dec' });
});

const day = (n: number, close: number | null) => ({ day: `2026-12-${String(n).padStart(2, '0')}`, close });

it('draws a small line where the closes were read, and says once what span the lines show', () => {
  const lines = { AAA: [day(1, 10), day(2, 11), day(3, 12)] };
  const { container } = render(<SimpleSetups data={account([strong('AAA'), strong('BBB', { score: 80 })])} lines={lines} />);
  const [first, second] = names();
  expect(first?.querySelectorAll('svg path')).toHaveLength(1);
  // A name whose closes could not be read keeps its row and has no line.
  expect(second?.querySelector('svg path')).toBeNull();
  expect(container.textContent?.match(/lines show 30 days/g)).toHaveLength(1);
});

it('draws two lines on one scale, whatever each share costs, and names its ends', () => {
  const lines = { AAA: [day(1, 10), day(2, 12)], BBB: [day(1, 400), day(2, 408)] };
  const { container } = render(<SimpleSetups data={account([strong('AAA'), strong('BBB', { score: 80 })])} lines={lines} />);
  const ends = names().slice(0, 2).map((row) => Number(row!.querySelector('svg path')!.getAttribute('d')!.split(' ').at(-1)));
  // +20% reaches the top of the scale; +2% is a tenth of the way up it.
  expect(ends).toEqual([4, 86.8]);
  expect(container.textContent).toContain('lines show 30 days, 0% to +20%');
});

it('keeps the row that names the lines before they are read, so the card does not grow when they join it', () => {
  const data = account([strong('AAA'), strong('BBB', { score: 80 })]);
  const row = (lines?: WatchLines) => {
    const { container, unmount } = render(<SimpleSetups data={data} lines={lines} />);
    const found = [...container.querySelectorAll('[data-lines-span]')].map((span) => ({ look: span.className, said: span.textContent, silent: span.getAttribute('aria-hidden') }));
    unmount();
    return found;
  };
  const waiting = row();
  const read = row({ AAA: [day(1, 10), day(2, 12)], BBB: [day(1, 400), day(2, 408)] });
  expect(waiting).toEqual([{ look: read[0]!.look, said: '\u00a0', silent: 'true' }]);
  expect(read).toEqual([{ look: waiting[0]!.look, said: 'lines show 30 days, 0% to +20%', silent: null }]);
});

it('says nothing about lines when none is drawn', () => {
  const none: (WatchLines | undefined)[] = [undefined, {}, { AAA: [day(1, 10), day(2, null)] }];
  for (const lines of none) {
    const { container } = render(<SimpleSetups data={account([strong('AAA')])} lines={lines} />);
    expect(container.textContent).not.toContain('lines show');
    expect(names()[0]?.querySelector('svg path')).toBeNull();
    cleanup();
  }
});

it('breaks the line at a day with no close and never joins across it', () => {
  render(<SimpleSetups data={account([strong('AAA')])} lines={{ AAA: [day(1, 10), day(2, 11), day(3, null), day(4, 12), day(7, 13)] }} />);
  const path = names()[0]?.querySelector('svg path')?.getAttribute('d') ?? '';
  // Two pieces: the pen is lifted once, over the missing day.
  expect(path.match(/M/g)).toHaveLength(2);
});

it('puts a contract and an insider purchase before the reasons from its prices, three at most, on that name alone', () => {
  const sourced = { AAA: [{ short: 'US Army contract, US$48m so far', long: 'US Army contract, signed 10 Dec, US$48m committed so far' }, { short: 'An officer bought US$1.0m', long: 'An officer bought US$1.0m of shares on 8 Dec' }] };
  render(<SimpleSetups data={account([strong('AAA', { distanceFromLow: 4.2 }), strong('BBB', { score: 80 })])} sourced={sourced} />);
  const drawn = names().map((row) => [...row.querySelectorAll('[data-reasons] [aria-hidden]')].map((tag) => tag.textContent));
  expect(drawn).toEqual([['US Army contract, US$48m so far', 'An officer bought US$1.0m', 'Volume 2x usual'], ['Volume 2x usual']]);
  expect(within(names()[0]!).getByRole('link', { name: /signed 10 Dec/ })).toBeTruthy();
});

it('never lists a name for a contract alone: which names are ones to watch does not change', () => {
  render(<SimpleSetups data={account([strong('WHY'), strong('NONE', { volumeRatio: 1 })])} sourced={{ NONE: [{ short: 'US Army contract', long: 'US Army contract' }] }} />);
  expect(names()).toHaveLength(1);
});
