// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { EconomyReport } from '@/components/economy/EconomyReport';
import { JUNE_2026, indicator } from '@/lib/economy/__tests__/fixtures';
import { readEconomy } from '@/lib/economy/read';

afterEach(cleanup);

it('opens a dated detail with genuine history, the matching pack section, and a route back', () => {
  const history = Array.from({ length: 37 }, (_, n) => ({
    period: new Date(Date.UTC(2023, 8 + n, 1)).toISOString().slice(0, 7),
    value: n === 36 ? 4.3 : 4,
  }));
  const read = readEconomy(JUNE_2026.map((i) => i.id === 'cpi' ? { ...i, history: history.slice(-8), chartHistory: history } : i));
  render(<EconomyReport read={read} today="2026-12-15" />);
  const tiles = document.querySelectorAll('button[aria-haspopup="dialog"]');
  expect(tiles).toHaveLength(18);
  const cpi = screen.getByRole('button', { name: /^Inflation / });
  expect(cpi.textContent).toContain('Trimmed mean 3.6%');
  expect(cpi.textContent).toContain('Year to Sep 2026');
  expect(screen.getByText('Inflation moved from 4.0% to 4.3%.')).toBeTruthy();
  fireEvent.click(cpi);
  // Read the named dialog directly. The drawer's safe-area padding breaks jsdom's style walker.
  const dialog = screen.getByLabelText('Inflation', { selector: '[role=dialog]' });
  const detail = within(dialog);
  expect(dialog.querySelector('[role=img]')?.getAttribute('aria-label')).toContain('September 2025');
  fireEvent.click(detail.getByText('3 years', { selector: 'button' }));
  expect(dialog.querySelector('[role=img]')?.getAttribute('aria-label')).toContain('September 2023');
  expect(detail.queryByText('10 years')).toBeNull();
  fireEvent.click(detail.getByText(/In the Chart Pack/, { selector: 'button' }));
  const pack = within(screen.getByLabelText('RBA Chart Pack', { selector: '[role=dialog]' }));
  expect(pack.getByText(/Australian Inflation · 2 series/).closest('details')?.open).toBe(true);
  expect(pack.getByText('Open the RBA PDF', { selector: 'a' }).getAttribute('href')).toBe('https://www.rba.gov.au/chart-pack/pdf/chart-pack.pdf');
  fireEvent.click(pack.getByText('Back to Inflation', { selector: 'button' }));
  expect(screen.getByLabelText('Inflation', { selector: '[role=dialog]' })).toBeTruthy();
});

it('shows missing figures without substituting zero and retires expired edition metadata', () => {
  const read = readEconomy(JUNE_2026.map((i) => i.id === 'cashRate' ? indicator('cashRate', { provenance: 'unavailable' }) : i));
  render(<EconomyReport read={read} today="2027-02-11" />);
  const cash = screen.getByRole('button', { name: /Cash rate Not available/ });
  expect(cash.textContent).toContain('RBA figure did not load.');
  expect(cash.textContent).not.toContain('%');
  expect(screen.queryByText(/Next pack due/)).toBeNull();
  expect(screen.queryByText(/Released 9 Dec/)).toBeNull();
  expect(screen.getByRole('button', { name: /GDP growth/ }).textContent).toContain('+0.4% in the quarter');
});

it('names the next figures on the cash rate tile and in its opened detail, and and an ABS tile with its own date, none before the calendar was read', () => {
  const read = readEconomy(JUNE_2026);
  render(<EconomyReport read={read} today="2026-12-18" />);
  const tile = (name: string) => [...document.querySelectorAll('button[aria-haspopup="dialog"]')].find((b) => b.getAttribute('aria-label')?.startsWith(`${name} `))!;
  expect(tile('Cash rate').textContent).toContain('Next decision 9 Feb 2027');
  expect([...document.querySelectorAll('button[aria-haspopup="dialog"]')].filter((b) => b.textContent?.includes('Next decision'))).toHaveLength(1);
  fireEvent.click(tile('Cash rate'));
  const dialog = document.querySelector('[role=dialog]')!;
  const next = [...dialog.querySelectorAll('p')].find((p) => p.textContent?.startsWith('Next figures'));
  expect(next?.textContent).toContain('RBA · 9 Feb 2027');
  expect(next?.querySelector('a')?.getAttribute('href')).toBe('https://www.rba.gov.au/schedules-events/board-meeting-schedules.html');
  cleanup();
  render(<EconomyReport read={read} today="2026-12-18" />);
  fireEvent.click(tile('Inflation'));
  const abs = [...document.querySelector('[role=dialog]')!.querySelectorAll('p')].find((p) => p.textContent?.startsWith('Next figures'));
  expect(abs?.textContent).toContain('ABS · 6 Jan 2027');
  expect(abs?.querySelector('a')?.getAttribute('href')).toBe('https://www.abs.gov.au/release-calendar/future-releases');
  expect(abs?.querySelector('a')?.textContent).toContain('ABS calendar');
  cleanup();
  render(<EconomyReport read={read} today="2026-12-17" />);
  fireEvent.click(tile('Inflation'));
  expect(document.querySelector('[role=dialog]')?.textContent).not.toContain('Next figures');
});

it('draws the context tiles by group, each with its period, and opens one without a verdict', () => {
  const live = (id: string, over: object) => indicator(id, { provenance: 'live', agency: 'RBA', history: [], annual: Number.NaN, annualSpan: '', ...over });
  const context = [
    live('dollar', { value: 0.6403, previous: 0.6425, period: '2026-12-17', unit: 'usd' }),
    live('commodityPrices', { value: 3.8, previous: 2.1, period: '2026-11', unit: 'yearChange' }),
    live('bondYield10', { value: 4.993, previous: 5.265, period: '2026-11', unit: 'percent' }),
    live('currentAccount', { value: -5, previous: -4.4, period: '2026-Q3', unit: 'percent' }),
  ];
  const read = { ...readEconomy(JUNE_2026), context };
  render(<EconomyReport read={read} today="2026-12-18" />);
  const tile = (name: string) => [...document.querySelectorAll('button[aria-haspopup="dialog"]')].find((b) => b.getAttribute('aria-label')?.startsWith(`${name} `))!;
  expect(document.querySelectorAll('button[aria-haspopup="dialog"]')).toHaveLength(22);
  expect(tile('The dollar').getAttribute('aria-label')).toContain('US$0.64');
  expect(tile('The dollar').textContent).toContain('17 Dec 2026');
  expect(tile('Commodity prices').textContent).toContain('+3.8%');
  expect(tile('Commodity prices').textContent).toContain('Year to Nov 2026');
  expect(tile('10-year bond yield').textContent).toContain('4.99%');
  expect(tile('Current account').textContent).toContain('Sep qtr 2026');
  expect(document.body.textContent).toContain('Trade and the dollar');
  fireEvent.click(tile('The dollar'));
  const dialog = document.querySelector('[role=dialog]')!;
  expect(dialog.textContent).toContain('What this measures');
  expect(dialog.textContent).toContain('RBA release');
  expect(dialog.textContent).not.toContain('Related figures');
});
