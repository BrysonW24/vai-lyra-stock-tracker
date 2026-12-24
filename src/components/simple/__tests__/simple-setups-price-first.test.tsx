// @vitest-environment jsdom
/**
 * "Setups turning up" leads with the price and its move (push goal F1). The founder, 24 Dec 2026, on this
 * card: "the numbers and strong is kind of meaningless - I want to make sure every single data point is
 * useful like the stock price or something and the movement not this random score thing, we can show that
 * if it's clicked". So a shut row reads the price and the day's move, and the score with its plain read is
 * what the row opens to.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData, SignalRow } from '@/types/scanner';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(cleanup);

const base = demoDashboardData.signals[0]!;
const strong = (symbol: string, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...base, symbol, companyName: `${symbol} Inc`, score: 91, status: 'strong_setup', sample: false, close: 182.4, priceChange1d: 1.2,
  priceFinal: true, priceDay: '2026-12-11', scoredOn: 'daily', macdState: 'Recovering', distanceFromLow: 4.2, explanation: { ...base.explanation, plainRead: undefined }, ...extra,
});
const account = (signals: SignalRow[]): DashboardData => ({ ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', signals, watchlist: [] }) as DashboardData;
/** The row's words with its opened area taken out: what a reader sees before a tap. */
function shut(row: HTMLElement) {
  const open = within(row).getByRole('button');
  const area = document.getElementById(open.getAttribute('aria-controls') ?? '') as HTMLElement;
  return { open, area, words: row.textContent?.replace(area.textContent ?? '', '') ?? '' };
}

it('reads the price and the move on the day it closed, and no score, while the row is shut', () => {
  render(<SimpleSetups data={account([strong('AAA')])} />);
  const { open, area, words } = shut(screen.getByRole('listitem'));
  expect(words).toContain('$182.40');
  expect(words).toContain('+1.2% on Friday');
  expect(words).not.toMatch(/91|Strong|out of 100/);
  expect(open.getAttribute('aria-expanded')).toBe('false');
  expect(area.hidden).toBe(true);
});

it('says "today" for the move while the session is still open, and shows a fall as a fall', () => {
  render(<SimpleSetups data={account([strong('AAA', { priceFinal: false, priceChange1d: -0.4 })])} />);
  expect(shut(screen.getByRole('listitem')).words).toContain('-0.4% today');
});

it('says the move was not read, rather than a nought', () => {
  render(<SimpleSetups data={account([strong('AAA', { priceChange1d: Number.NaN })])} />);
  const { words } = shut(screen.getByRole('listitem'));
  expect(words).toContain('Move not read');
  expect(words).not.toMatch(/0\.0%/);
});

it('opens to the score, its word and the plain read, and shuts again', () => {
  render(<SimpleSetups data={account([strong('AAA')])} />);
  const row = screen.getByRole('listitem');
  fireEvent.click(within(row).getByRole('button', { name: 'AAA score' }));
  const { open, area } = shut(row);
  expect(open.getAttribute('aria-expanded')).toBe('true');
  expect(area.hidden).toBe(false);
  expect(area.textContent).toContain('Score 91');
  expect(area.textContent).toContain('Strong');
  expect(area.textContent).toContain("Lyra's score, out of 100");
  expect(area.textContent).toContain('Beaten down and turning up. Momentum is improving but has not confirmed. It sits 4% above its 60-day low.');
  fireEvent.click(open);
  expect(shut(row).area.hidden).toBe(true);
});

it('keeps the order by score, highest first, though the row no longer prints it', () => {
  render(<SimpleSetups data={account([strong('LOW', { score: 76 }), strong('TOP', { score: 95 }), strong('MID', { score: 84 })])} />);
  expect(screen.getAllByRole('listitem').map((row) => within(row).getByRole('link').textContent)).toEqual(['TOP', 'MID', 'LOW']);
});

it('still takes the reader to the ticker page from the symbol', () => {
  render(<SimpleSetups data={account([strong('AAA')])} />);
  expect(screen.getByRole('link', { name: 'AAA' }).getAttribute('href')).toBe('/tickers/AAA');
});
