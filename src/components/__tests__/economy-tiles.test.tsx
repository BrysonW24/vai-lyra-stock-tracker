// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { EconomyReport } from '@/components/economy/EconomyReport';
import { CHART_PACK, CHART_PACK_PDF } from '@/lib/economy/chart-pack-map';
import { JUNE_2026, indicator } from '@/lib/economy/__tests__/fixtures';
import { readEconomy } from '@/lib/economy/read';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

const tiles = () => [...document.querySelectorAll('button[aria-haspopup="dialog"]')];
const tile = (name: string) => tiles().find((b) => b.getAttribute('aria-label')?.startsWith(`${name} `))!;
/** The opened detail. Read the named dialog directly: the drawer's safe-area padding breaks jsdom's style walker. */
const dialog = (name: string) => screen.getByLabelText(name, { selector: '[role=dialog]' });

it('draws the five groups of the render, and opens a dated detail with its verdict and its Chart Pack section', () => {
  const history = Array.from({ length: 37 }, (_, n) => ({
    period: new Date(Date.UTC(2023, 8 + n, 1)).toISOString().slice(0, 7),
    value: n === 36 ? 4.3 : 4,
  }));
  const read = readEconomy(JUNE_2026.map((i) => i.id === 'cpi' ? { ...i, history: history.slice(-8), chartHistory: history } : i));
  render(<EconomyReport read={read} today="2026-12-15" />);
  expect([...document.querySelectorAll('h2')].map((h) => h.textContent)).toEqual(expect.arrayContaining(['Rates and prices', 'Growth', 'Jobs and pay', 'Households']));
  // Underemployment, participation and the contributions to growth are one tap deeper, in a detail.
  expect(tiles()).toHaveLength(11);
  expect(document.body.textContent).not.toContain('Contributions to GDP growth');
  expect(tile('Underemployment')).toBeUndefined();
  // Hours worked and Income per person gave up their tiles: they stay in the living verdict's Related figures.
  expect(tile('Hours worked')).toBeUndefined();
  expect(tile('Income per person')).toBeUndefined();
  const jobs = tile('Jobs growth');
  expect(jobs.textContent).toContain('+0.7%');
  expect(jobs.textContent).toContain('Hours worked +2.');
  expect(jobs.textContent).toContain('Year to Nov 2026');
  expect(tile('House prices').textContent).toContain('-0.07%');
  expect(tile('House prices').textContent).toContain('Year to Sep qtr 2026');
  const order = (title: string) => [...document.querySelector(`section:has(h2)`) ? document.querySelectorAll('section') : []].find((s) => s.querySelector('h2')?.textContent === title);
  expect([...order('Jobs and pay')!.querySelectorAll('button')].map((b) => b.querySelector('span')?.textContent).slice(0, 2)).toEqual(['Unemployment', 'Jobs growth']);
  expect([...order('Households')!.querySelectorAll('button')].map((b) => b.querySelector('span')?.textContent)).toEqual(['Household saving', 'House prices']);
  const cpi = tile('Inflation');
  expect(cpi.textContent).toContain('Trimmed mean 3.6%');
  expect(cpi.textContent).toContain('Year to Sep 2026');
  fireEvent.click(cpi);
  const detail = within(dialog('Inflation'));
  expect(dialog('Inflation').querySelector('[role=img]')?.getAttribute('aria-label')).toContain('September 2025');
  fireEvent.click(detail.getByText('3 years', { selector: 'button' }));
  expect(dialog('Inflation').querySelector('[role=img]')?.getAttribute('aria-label')).toContain('September 2023');
  expect(detail.queryByText('10 years')).toBeNull();
  // The verdict that sat in "What these figures mean" is in the detail of the figure it reads.
  const prices = read.questions.find((q) => q.id === 'prices')!;
  expect(dialog('Inflation').textContent).toContain(prices.answer);
  expect(dialog('Inflation').textContent).toContain('What this cannot tell you');
  const section = CHART_PACK.find((s) => s.slug === 'australian-inflation')!;
  const drawn = section.charts.filter((c) => c.drawn.length > 0).length;
  const pack = detail.getByText(`In the Chart Pack · ${drawn} charts`, { selector: 'a' });
  expect(pack.getAttribute('href')).toBe('/economy/chart-pack?section=australian-inflation');
});

it('opens the growth detail with the contributions to growth, and the jobs detail with underemployment and participation', () => {
  render(<EconomyReport read={readEconomy(JUNE_2026)} today="2026-12-15" />);
  fireEvent.click(tile('GDP growth'));
  expect(dialog('GDP growth').textContent).toMatch(/Where the .+'s growth came from/);
  cleanup();
  render(<EconomyReport read={readEconomy(JUNE_2026)} today="2026-12-15" />);
  fireEvent.click(tile('Unemployment'));
  const related = within(dialog('Unemployment')).getByText('Related figures').closest('details')!;
  expect(related.textContent).toContain('Underemployment');
  expect(related.textContent).toContain('Participation');
});

it('shows missing figures without substituting zero, says when they were tried, and retires expired edition metadata', () => {
  const read = readEconomy(JUNE_2026.map((i) => i.id === 'cashRate' ? indicator('cashRate', { provenance: 'unavailable' }) : i));
  render(<EconomyReport read={read} today="2027-02-11" />);
  const cash = screen.getByRole('button', { name: /Cash rate Not available/ });
  expect(cash.textContent).toContain('Not available');
  expect(cash.textContent).toContain('RBA figure did not load. Tried 11 Feb.');
  expect(cash.textContent).not.toContain('%');
  const n = read.missing.length;
  expect(screen.getByText(`${['No', 'One', 'Two', 'Three', 'Four'][n]} ${n === 1 ? 'figure' : 'figures'} could not be fetched.`)).toBeTruthy();
  expect(screen.getByText('Lyra shows nothing in their place.')).toBeTruthy();
  expect(screen.queryByText(/Next pack due/)).toBeNull();
  expect(screen.queryByText(/released 9 Dec/)).toBeNull();
  expect(screen.getByRole('heading', { name: 'RBA Chart Pack' })).toBeTruthy();
  expect(tile('GDP growth').textContent).toContain('+0.4% in the quarter');
});

it('names the next figures on the cash rate tile and in its opened detail, and an ABS tile with its own date, none before the calendar was read', () => {
  const read = readEconomy(JUNE_2026);
  render(<EconomyReport read={read} today="2026-12-18" />);
  expect([...tile('Cash rate').querySelectorAll('span')].map((span) => span.textContent)).toContain('Next decision 9 Feb');
  // The reading's month moves up beside its change, so the tile still dates its figure.
  expect(tile('Cash rate').textContent).toContain('Up 0.24 pts, Oct 2026');
  expect(tiles().filter((b) => b.textContent?.includes('Next decision'))).toHaveLength(1);
  fireEvent.click(tile('Cash rate'));
  const next = [...document.querySelector('[role=dialog]')!.querySelectorAll('p')].find((p) => p.textContent?.startsWith('Next figures'));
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

it('draws the context tiles by group, each with its period and what it is, and opens one without a verdict', () => {
  const live = (id: string, over: object) => indicator(id, { provenance: 'live', agency: 'RBA', history: [], annual: Number.NaN, annualSpan: '', ...over });
  const context = [
    live('dollar', { value: 0.6403, previous: 0.6425, period: '2026-12-17', unit: 'usd' }),
    live('commodityPrices', { value: 3.8, previous: 2.1, period: '2026-11', unit: 'yearChange' }),
    live('bondYield10', { value: 4.993, previous: 5.265, period: '2026-11', unit: 'percent' }),
    live('currentAccount', { value: -5, previous: -4.4, period: '2026-Q3', unit: 'percent' }),
  ];
  const read = { ...readEconomy(JUNE_2026), context };
  render(<EconomyReport read={read} today="2026-12-18" />);
  expect(tiles()).toHaveLength(13);
  expect(tile('The dollar').getAttribute('aria-label')).toContain('US$0.64,');
  expect(tile('The dollar').textContent).not.toContain('US$0.6403');
  expect(tile('The dollar').textContent).toContain('17 Dec 2026');
  expect(tile('Commodity prices').textContent).toContain('+3.8%');
  expect(tile('Commodity prices').textContent).toContain('RBA index');
  expect(tile('Commodity prices').textContent).toContain('Year to Nov 2026');
  expect(tile('10-year bond yield').textContent).toContain('4.99%');
  expect(tile('10-year bond yield').textContent).toContain('Down 0.27 pts');
  expect(tile('Current account').textContent).toContain('Share of GDP');
  expect(tile('Current account').textContent).toContain('Sep qtr 2026');
  expect(document.body.textContent).toContain('Trade and the dollar');
  fireEvent.click(tile('The dollar'));
  const opened = document.querySelector('[role=dialog]')!;
  // The tile quotes two places, as drawn; the detail keeps the RBA's four.
  expect(opened.textContent).toContain('US$0.6403');
  expect(opened.textContent).toContain('What this measures');
  expect(opened.textContent).toContain('RBA release');
  expect(opened.textContent).not.toContain('Related figures');
});

it('leads the finding with the living-standards verdict only when output grew, and dates it', () => {
  const read = readEconomy(JUNE_2026);
  const { container } = render(<EconomyReport read={{ ...read, livingStandards: 'under-pressure' }} today="2026-12-15" />);
  // Sentences keeps the last two words of a line together with a no-break space.
  const words = (el: Element | null) => el?.textContent?.replace(/\u00a0/g, ' ') ?? '';
  const finding = words(screen.getByText('Bigger, not better off per person.').parentElement);
  expect(finding).toContain('Output grew 2.1%.');
  expect(finding).toContain('Per person it grew 0.7%.');
  expect(finding).toContain('Year to Jun qtr 2026');
  expect(container.querySelector('.bg-accent-tint')).toBeTruthy();
  cleanup();
  render(<EconomyReport read={{ ...read, livingStandards: 'improving' }} today="2026-12-15" />);
  expect(screen.getByText('Bigger, and better off per person.')).toBeTruthy();
  cleanup();
  const shrank = readEconomy(JUNE_2026.map((i) => i.id === 'gdp' ? { ...i, annual: -0.3 } : i));
  render(<EconomyReport read={{ ...shrank, livingStandards: 'under-pressure' }} today="2026-12-15" />);
  expect(screen.queryByText(/^Bigger/)).toBeNull();
  expect(screen.getByText('Output fell 0.3%.')).toBeTruthy();
});

it('closes with the Chart Pack, the digest of what moved, and a source line to how to read the figures', () => {
  // The digest compares each figure with the reading before it, so it needs at least two readings.
  const withHistory = JUNE_2026.map((i) => i.id === 'cpi'
    ? { ...i, history: [{ period: '2026-08', value: 4.0 }, { period: '2026-09', value: 4.3 }] }
    : i.id === 'wages' ? { ...i, history: [{ period: '2026-Q1', value: 3.2 }, { period: '2026-Q2', value: 3.2 }] } : i);
  render(<EconomyReport read={readEconomy(withHistory)} today="2026-12-15" />);
  expect(screen.getByRole('heading', { name: "This month's Chart Pack" })).toBeTruthy();
  expect(screen.getByText('RBA · released 9 Dec 2026 · 110 charts')).toBeTruthy();
  expect(screen.getByText('Next pack due 10 Feb 2027.')).toBeTruthy();
  expect(screen.getByText('Read in Lyra', { selector: 'a' }).getAttribute('href')).toBe('/economy/chart-pack');
  const pdf = screen.getByText('Open the RBA PDF', { selector: 'a' });
  expect(pdf.getAttribute('href')).toBe(CHART_PACK_PDF);
  expect(pdf.getAttribute('target')).toBe('_blank');
  const digest = within(screen.getByRole('region', { name: 'What changed since the last figures' }));
  expect(digest.getByText('Inflation rose to 4.3%, from 4.0%.')).toBeTruthy();
  expect(digest.getByText('Consumer Price Inflation · Sep 2026')).toBeTruthy();
  expect(digest.getByText('Wages held at 3.2%.')).toBeTruthy();
  expect(digest.getByText("Lyra's comparison of each figure with the reading before it.")).toBeTruthy();
  expect(digest.getByText("The RBA publishes charts only; these words are not the RBA's.")).toBeTruthy();
  expect(screen.getByText('How it works', { selector: 'a' }).getAttribute('href')).toBe('/economy/how-to-read');
  expect(document.body.textContent).not.toContain('What these figures mean');
});

it('opens the figure that carries a verdict from a Simple-mode link, and forgets the link on close', () => {
  window.history.replaceState(null, '', '/economy#jobs');
  render(<EconomyReport read={readEconomy(JUNE_2026)} today="2026-12-15" />);
  expect(dialog('Unemployment')).toBeTruthy();
  fireEvent.click(within(dialog('Unemployment')).getByLabelText('Close'));
  expect(window.location.hash).toBe('');
  expect(screen.queryByRole('dialog')).toBeNull();
  cleanup();
  window.history.replaceState(null, '', '/economy#living');
  render(<EconomyReport read={readEconomy(JUNE_2026)} today="2026-12-15" />);
  // The living question's first figure that is on screen: Income per person has no tile now, so it is What pay buys.
  const living = dialog('What pay buys');
  expect(living).toBeTruthy();
  expect(living.textContent).toContain('Related figures');
  fireEvent.click(within(living).getByText('Related figures'));
  expect(living.textContent).toContain('Real income per person');
  expect(living.textContent).toContain('Hours worked');
});
