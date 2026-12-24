// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import { EconomyReport } from '@/components/economy/EconomyReport';
import { CHART_PACK, CHART_PACK_PDF } from '@/lib/economy/chart-pack-map';
import { JUNE_2026, indicator } from '@/lib/economy/__tests__/fixtures';
import { readEconomy } from '@/lib/economy/read';

/** The page at a width: from 1280 a figure opens in the right panel, under it as its own page (explore-economy.html). */
function at(width: number) {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('min-width: 1280px') && width >= 1280,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  vi.clearAllMocks();
  // Most of these read the opened figure, which the panel shows from 1280.
  at(1280);
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

/** The tiles: each figure's link, named by its reading. Related figures inside the panel carry no such name. */
const tiles = () => [...document.querySelectorAll<HTMLAnchorElement>('a[href^="/economy/"][aria-label]')].filter((a) => !a.closest('[role=dialog]'));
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
  // The page carries the name the menu opens it by.
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Australian Economy');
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
  expect([...order('Jobs and pay')!.querySelectorAll('a')].map((b) => b.querySelector('span')?.textContent).slice(0, 2)).toEqual(['Unemployment', 'Jobs growth']);
  expect([...order('Households')!.querySelectorAll('a')].map((b) => b.querySelector('span')?.textContent)).toEqual(['Household saving', 'House prices']);
  const cpi = tile('Inflation');
  expect(cpi.textContent).toContain('Trimmed mean 3.6%');
  expect(cpi.textContent).toContain('Year to Sep 2026');
  // Growth that its series gives as a plain percent is drawn with its sign, as the render draws it.
  expect(tile('Wages').textContent).toContain('+3.2%');
  expect(tile('GDP per person').textContent).toContain('Population +1.4%');
  // Four across from 1280, so a group of four fills its row and no third of the page stands empty.
  expect(cpi.closest('.grid')?.className.split(' ')).toEqual(expect.arrayContaining(['grid-cols-2', 'md:grid-cols-3', 'xl:grid-cols-4']));
  fireEvent.click(cpi);
  const detail = within(dialog('Inflation'));
  // Frame 3 draws the chart at 3 years.
  expect(dialog('Inflation').querySelector('[role=img]')?.getAttribute('aria-label')).toContain('September 2023');
  fireEvent.click(detail.getByText('1 year', { selector: 'button' }));
  expect(dialog('Inflation').querySelector('[role=img]')?.getAttribute('aria-label')).toContain('September 2025');
  expect(detail.queryByText('10 years')).toBeNull();
  // The verdict that sat in "What these figures mean" is in the detail of the figure it reads.
  const prices = read.questions.find((q) => q.id === 'prices')!;
  expect(dialog('Inflation').textContent).toContain(prices.answer);
  expect(dialog('Inflation').textContent).toContain('What this cannot tell you');
  const section = CHART_PACK.find((s) => s.slug === 'australian-inflation')!;
  const drawn = section.charts.filter((c) => c.drawn.length > 0).length;
  // Read the panel directly: a role query walks its styles, which jsdom cannot read.
  const pack = dialog('Inflation').querySelector<HTMLAnchorElement>('section[aria-label="About this figure"] a[href^="/economy/chart-pack"]')!;
  expect(pack.textContent).toContain(`${drawn} charts`);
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
  const cash = screen.getByRole('link', { name: /Cash rate Not available/ });
  expect(cash.textContent).toContain('Not available');
  // The RBA publishes a series in a statistical table, as the render says.
  expect(cash.textContent).toContain('RBA table did not load. Tried 11 Feb.');
  expect(cash.textContent).not.toContain('%');
  // The notice counts the tiles that say so under it, as drawn.
  const n = tiles().filter((a) => a.textContent?.includes('Not available')).length;
  expect(n).toBeGreaterThan(0);
  expect(screen.getByText(`${['No', 'One', 'Two', 'Three', 'Four'][n]} ${n === 1 ? 'figure' : 'figures'} could not be fetched.`)).toBeTruthy();
  expect(screen.getByText('Lyra shows nothing in their place.')).toBeTruthy();
  expect(screen.queryByText(/Next pack due/)).toBeNull();
  expect(screen.queryByText(/released 9 Dec/)).toBeNull();
  expect(screen.getByRole('heading', { name: 'RBA Chart Pack' })).toBeTruthy();
  expect(tile('GDP growth').textContent).toContain('+0.4% in the quarter');
});

it('counts the tiles that did not load in the notice above them, and names none of them', () => {
  const gone = new Set(['cashRate', 'unemployment', 'cpiTrimmed']);
  const read = readEconomy(JUNE_2026.map((i) => gone.has(i.id) ? indicator(i.id, { provenance: 'unavailable' }) : i));
  render(<EconomyReport read={read} today="2027-02-11" />);
  // Trimmed mean has no tile of its own: it is the second line of Inflation's, which loaded.
  expect(tiles().filter((a) => a.textContent?.includes('Not available')).map((a) => a.querySelector('span')?.textContent)).toEqual(['Cash rate', 'Unemployment']);
  expect(screen.getByText('Two figures could not be fetched.')).toBeTruthy();
  // The render's notice is two lines. Each tile says for itself that it did not load, and why.
  expect(read.missing.length).toBeGreaterThan(2);
  expect(screen.queryByText(read.missing.join(', '))).toBeNull();
  expect(tile('Unemployment').textContent).toContain('ABS figure did not load. Tried 11 Feb.');
});

it('names the next figures on the cash rate tile and in its opened detail, and an ABS tile with its own date, none before the calendar was read', () => {
  const read = readEconomy(JUNE_2026);
  render(<EconomyReport read={read} today="2026-12-18" />);
  expect([...tile('Average cash rate').querySelectorAll('span')].map((span) => span.textContent)).toContain('Next decision 9 Feb');
  // The reading's month moves up beside its change, so the tile still dates its figure.
  // It is the month's average, which can sit off the RBA's target, and its name says so.
  expect(tile('Average cash rate').textContent).toContain('Up 0.24 pts, Oct 2026');
  expect(tiles().filter((b) => b.textContent?.includes('Next decision'))).toHaveLength(1);
  fireEvent.click(tile('Average cash rate'));
  // Frame 3's parts card names the next figures; the calendar they come from sits under What this measures.
  // Read the panel directly: a role query walks its styles, which jsdom cannot read.
  const opened = () => document.querySelector('[role=dialog]')!;
  const parts = () => opened().querySelector('section[aria-label="The parts"]')!;
  const calendar = (words: string) => [...opened().querySelectorAll('a')].find((a) => a.textContent?.includes(words));
  expect(parts().textContent).toContain('Next figures');
  expect(parts().textContent).toContain('RBA · 9 Feb 2027');
  expect(calendar('RBA schedule')?.getAttribute('href')).toBe('https://www.rba.gov.au/schedules-events/board-meeting-schedules.html');
  cleanup();
  render(<EconomyReport read={read} today="2026-12-18" />);
  fireEvent.click(tile('Inflation'));
  expect(parts().textContent).toContain('ABS · 6 Jan 2027');
  expect(calendar('ABS calendar')?.getAttribute('href')).toBe('https://www.abs.gov.au/release-calendar/future-releases');
  cleanup();
  render(<EconomyReport read={read} today="2026-12-17" />);
  fireEvent.click(tile('Inflation'));
  expect(document.querySelector('[role=dialog]')?.textContent).not.toContain('Next figures');
  expect(calendar('ABS calendar')).toBeUndefined();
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

it('leads the finding with the living-standards verdict only when output grew, and leaves its period to the two tiles it reads', () => {
  const read = readEconomy(JUNE_2026);
  const { container } = render(<EconomyReport read={{ ...read, livingStandards: 'under-pressure' }} today="2026-12-15" />);
  // Sentences keeps the last two words of a line together with a no-break space.
  const words = (el: Element | null) => el?.textContent?.replace(/\u00a0/g, ' ') ?? '';
  const finding = words(screen.getByText('Bigger, not better off per person.').parentElement);
  expect(finding).toContain('Output grew 2.1%.');
  expect(finding).toContain('Per person it grew 0.7%.');
  // As drawn, the finding is its headline and its two figures. The tiles it reads carry the period.
  expect(finding).not.toContain('Year to');
  expect(tile('GDP growth').textContent).toContain('Year to Jun qtr 2026');
  expect(tile('GDP per person').textContent).toContain('Year to Jun qtr 2026');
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
    : i.id === 'gdp' ? { ...i, history: [{ period: '2026-Q1', value: 0.3 }, { period: '2026-Q2', value: 0.4 }] }
    : i.id === 'savingRatio' ? { ...i, history: [{ period: '2026-Q1', value: 6.4 }, { period: '2026-Q2', value: 6.5 }] } : i);
  // The dollar is read daily, so the digest compares it with a month before, as its tile does.
  const days = [{ period: '2026-11-17', value: 0.652 }, { period: '2026-12-17', value: 0.6603 }];
  const dollar = indicator('dollar', { agency: 'RBA', unit: 'usd', value: 0.6603, previous: 0.659, period: '2026-12-17', chartHistory: days });
  render(<EconomyReport read={{ ...readEconomy(withHistory), context: [dollar] }} today="2026-12-15" />);
  expect(screen.getByRole('heading', { name: "This month's Chart Pack" })).toBeTruthy();
  expect(screen.getByText('RBA · released 9 Dec 2026 · 110 charts')).toBeTruthy();
  expect(screen.getByText('Next pack due 10 Feb 2027.')).toBeTruthy();
  expect(screen.getByText('Read in Lyra', { selector: 'a' }).getAttribute('href')).toBe('/economy/chart-pack');
  const pdf = screen.getByText('Open the RBA PDF', { selector: 'a' });
  expect(pdf.getAttribute('href')).toBe(CHART_PACK_PDF);
  expect(pdf.getAttribute('target')).toBe('_blank');
  const digest = within(screen.getByRole('region', { name: 'What changed since the last figures' }));
  // The render's rows in its order, each in its own words. The cash rate has no reading before it here, so it has no row.
  expect(digest.getAllByRole('listitem').map((row) => row.firstElementChild?.textContent)).toEqual([
    'Inflation rose to 4.3%, from 4.0%.',
    'Growth picked up to 0.4% in the quarter, from 0.3%.',
    'Unemployment held at 4.7%.',
    'Households saved more: 6.5% of income, from 6.4%.',
    'The dollar rose to US$0.66.',
  ]);
  // Each row names the Chart Pack chart it sits in and its period, without the year the tiles carry.
  expect(digest.getByText('Consumer Price Inflation · Sep')).toBeTruthy();
  expect(digest.getByText('Australian Dollar · 17 Dec')).toBeTruthy();
  expect(digest.getByText("Lyra's comparison of each figure with the reading before it.")).toBeTruthy();
  expect(digest.getByText("The RBA publishes charts only; these words are not the RBA's.")).toBeTruthy();
  expect(screen.getByText('How to read these', { selector: 'a' }).getAttribute('href')).toBe('/economy/how-to-read');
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
  fireEvent.click(within(living).getByText('What this means'));
  expect(living.textContent).toContain('Real income per person');
  expect(living.textContent).toContain('Hours worked');
});

it('opens each verdict\'s figure from a Simple-mode link: in the panel from 1280, as its own page under it', () => {
  const read = readEconomy(JUNE_2026);
  for (const [hash, name] of [['growth', 'GDP growth'], ['prices', 'Inflation'], ['jobs', 'Unemployment'], ['living', 'What pay buys']] as const) {
    at(1280);
    window.history.replaceState(null, '', `/economy#${hash}`);
    render(<EconomyReport read={read} today="2026-12-15" />);
    expect(dialog(name)).toBeTruthy();
    const href = tile(name).getAttribute('href');
    expect(href).toMatch(/^\/economy\/[A-Za-z0-9]+$/);
    cleanup();
    // Under 1280 the address is replaced by the figure's page, so Back returns to where the reader came from.
    at(375);
    window.history.replaceState(null, '', `/economy#${hash}`);
    render(<EconomyReport read={read} today="2026-12-15" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(router.replace).toHaveBeenLastCalledWith(href);
    cleanup();
  }
  expect(router.push).not.toHaveBeenCalled();
});

it('makes every tile a link to its figure\'s page, which opens the right panel only from 1280 and only on a plain click', () => {
  at(375);
  render(<EconomyReport read={readEconomy(JUNE_2026)} today="2026-12-15" />);
  expect(tile('Inflation').getAttribute('href')).toBe('/economy/cpi');
  expect(tiles().map((a) => a.getAttribute('href')).every((href) => /^\/economy\/[A-Za-z0-9]+$/.test(href ?? ''))).toBe(true);
  expect(screen.queryByRole('dialog')).toBeNull();
  cleanup();
  at(1280);
  render(<EconomyReport read={readEconomy(JUNE_2026)} today="2026-12-15" />);
  // A click with a key held opens the page in a new tab, as the browser does: the panel stays shut.
  fireEvent.click(tile('Inflation'), { ctrlKey: true });
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(tile('Inflation'));
  expect(dialog('Inflation')).toBeTruthy();
});

it('opens a related figure from the panel in its place, and links each one to its own page', () => {
  render(<EconomyReport read={readEconomy(JUNE_2026)} today="2026-12-15" />);
  fireEvent.click(tile('Unemployment'));
  const fold = within(dialog('Unemployment')).getByText('What this means').closest('details')!;
  const rows = [...fold.querySelectorAll<HTMLAnchorElement>('a[href^="/economy/"]')];
  expect(rows.length).toBeGreaterThan(0);
  // The figure whose detail this is stays a plain row.
  expect(rows.map((a) => a.getAttribute('href'))).not.toContain('/economy/unemployment');
  const underemployment = rows.find((a) => a.textContent?.includes('Underemployment'))!;
  expect(underemployment.getAttribute('href')).toBe('/economy/underemployment');
  fireEvent.click(underemployment);
  expect(dialog('Underemployment')).toBeTruthy();
  expect(screen.queryByLabelText('Unemployment', { selector: '[role=dialog]' })).toBeNull();
});

it('starts a related figure afresh in the panel: its own chart range, rows folded, at the top, on Close', () => {
  const history = Array.from({ length: 37 }, (_, n) => ({
    period: new Date(Date.UTC(2023, 8 + n, 1)).toISOString().slice(0, 7),
    value: 4 + n / 100,
  }));
  const long = new Set(['unemployment', 'underemployment']);
  render(<EconomyReport read={readEconomy(JUNE_2026.map((i) => long.has(i.id) ? { ...i, history: history.slice(-8), chartHistory: history } : i))} today="2026-12-15" />);
  fireEvent.click(tile('Unemployment'));
  const first = dialog('Unemployment');
  fireEvent.click(within(first).getByText('1 year'));
  expect(first.querySelector('[role=img]')?.getAttribute('aria-label')).toContain('September 2025');
  const fold = within(first).getByText('What this means').closest('details')!;
  fireEvent.click(within(first).getByText('What this means'));
  expect(fold.open).toBe(true);
  first.scrollTop = 600;
  fireEvent.click([...fold.querySelectorAll('a')].find((a) => a.textContent?.includes('Underemployment'))!);
  const next = dialog('Underemployment');
  // The panel itself stays: it is not closed and opened again.
  expect(next).toBe(first);
  expect(next.querySelector('[role=img]')?.getAttribute('aria-label')).toContain('September 2023');
  expect([...next.querySelectorAll('details')].some((d) => d.open)).toBe(false);
  expect(next.scrollTop).toBe(0);
  expect(document.activeElement).toBe(within(next).getByLabelText('Close'));
});
