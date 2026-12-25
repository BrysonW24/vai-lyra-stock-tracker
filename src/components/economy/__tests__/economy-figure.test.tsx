// @vitest-environment jsdom
/**
 * explore-economy.html frame 3 as its own page, how a figure opens on a phone: the render's back row, the
 * figure with its change and companion, the chart, its parts and the next figures, its Chart Pack section,
 * Ask Lyra and what it measures. The verdict is one line; what it means is one tap deeper.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

import { EconomyFigure, EconomyReport } from '@/components/economy/EconomyReport';
import { OPEN_LAUNCHER_EVENT } from '@/lib/launcher-events';
import { JUNE_2026, indicator } from '@/lib/economy/__tests__/fixtures';
import { readEconomy } from '@/lib/economy/read';

afterEach(cleanup);

it('heads the figure with the page it belongs to, then its label and period, the figure, its change and its companion', () => {
  render(<EconomyFigure read={readEconomy(JUNE_2026)} id="cpi" today="2026-12-18" />);
  expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Australian Economy']);
  expect(screen.getByLabelText('Back')).toBeTruthy();
  expect(screen.getByText('Inflation · year to Sep 2026')).toBeTruthy();
  // Rising inflation is bad for households, so its change is in the down tone, as drawn.
  const change = screen.getByText(/^up from /);
  expect(change.className).toContain('text-negative');
  expect(screen.getByText('Trimmed mean 3.6%. The RBA aims for 2 to 3%.')).toBeTruthy();
});

it('draws the chart in a card from 3 years, then the parts and the next figures', () => {
  const history = Array.from({ length: 37 }, (_, n) => ({
    period: new Date(Date.UTC(2023, 8 + n, 1)).toISOString().slice(0, 7),
    value: n === 36 ? 4.3 : 4,
  }));
  const read = readEconomy(JUNE_2026.map((i) => i.id === 'cpi' ? { ...i, history: history.slice(-8), chartHistory: history } : i));
  const { container } = render(<EconomyFigure read={read} id="cpi" today="2026-12-18" />);
  expect(container.querySelector('[role=img]')?.getAttribute('aria-label')).toContain('September 2023');
  // The credit keeps its last two words together, with a no-break space.
  expect(container.querySelector('figcaption')?.textContent).toMatch(/^Lyra's chart from ABS\sdata\./);
  // It names the publication and the period as frame 3 writes them, not the agency's code for the series.
  expect(container.querySelector('figcaption')?.textContent?.replace(/\u00a0/g, ' ')).toContain('Source: ABS, Consumer Price Index, Sep 2026.');
  expect(container.querySelector('figcaption')?.textContent).not.toContain('3.10001');
  // The card as frame 3 draws it: the chart, the ranges under it, the credit. The page is headed with the
  // figure's name, so the card does not repeat it, and the chosen range says how far back the line goes.
  const figure = container.querySelector('figure')!;
  const range = within(figure).getByText('3 years', { selector: 'button' });
  expect(figure.querySelector('[role=img]')!.compareDocumentPosition(range) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(figure).queryByText('Inflation')).toBeNull();
  expect(figure.textContent).not.toContain('September 2023 ·');
  // Every reading is still one tap down.
  expect(within(figure).getByText('View readings')).toBeTruthy();
  const parts = screen.getByRole('region', { name: 'The parts' });
  expect(within(parts).getByText('Headline')).toBeTruthy();
  expect(within(parts).getByText('Trimmed mean')).toBeTruthy();
  expect(parts.textContent).toContain('ABS · 6 Jan 2027');
  // Both of these are for September, so neither row repeats the period the page is headed with.
  expect(parts.textContent).not.toContain('Sep 2026');
});

it('credits an RBA chart without naming the RBA twice, and says where the line starts and ends when there is no range to choose', () => {
  const days = [{ period: '2026-11-17', value: 0.652 }, { period: '2026-12-17', value: 0.6603 }];
  const dollar = indicator('dollar', { agency: 'RBA', unit: 'usd', value: 0.6603, previous: 0.659, period: '2026-12-17', history: days });
  const { container } = render(<EconomyFigure read={{ ...readEconomy(JUNE_2026), context: [dollar] }} id="dollar" today="2026-12-18" />);
  // Sentences keeps the last two words of a line together with a no-break space.
  const words = container.querySelector('figure')?.textContent?.replace(/\u00a0/g, ' ') ?? '';
  expect(words).toContain("Lyra's chart from RBA data.");
  expect(words).toContain('Source: RBA, statistical table F11.1, 17 Dec 2026.');
  expect(words).toContain('17 Nov 2026 · US$0.6520');
  expect(words).toContain('17 Dec 2026 · US$0.6603');
});

it('dates the second figure in the parts when it covers another period', () => {
  const partsOf = (id: string) => {
    cleanup();
    render(<EconomyFigure read={readEconomy(JUNE_2026)} id={id} today="2026-12-18" />);
    return screen.getByRole('region', { name: 'The parts' }).textContent;
  };
  // GDP per person is the June quarter's, Population the March quarter's.
  expect(partsOf('gdpPerCapita')).toMatch(/Population.*Year to Mar qtr 2026/);
  // Jobs growth is monthly, Hours worked quarterly.
  expect(partsOf('jobsGrowth')).toMatch(/Hours worked.*Year to Jun qtr 2026/);
});

it('opens its Chart Pack section and what it measures from one card of kit rows, and asks Lyra about it', () => {
  render(<EconomyFigure read={readEconomy(JUNE_2026)} id="cpi" today="2026-12-18" />);
  const card = screen.getByRole('region', { name: 'About this figure' });
  expect(within(card).getByRole('link', { name: /In the Chart Pack/ }).getAttribute('href')).toBe('/economy/chart-pack?section=australian-inflation');
  // What this measures opens in place, with the release and the calendar the next figures come from.
  const measures = within(card).getByText('What this measures').closest('details')!;
  expect(measures.open).toBe(false);
  expect(measures.textContent).toContain('ABS release');
  // The agency's own key for the series, which the chart's credit no longer carries, is kept here.
  expect(within(measures).getByText(/^Series: /).textContent).toBe(`Series: ${readEconomy(JUNE_2026).questions.flatMap((q) => q.indicators).find((i) => i.id === 'cpi')!.seriesKey}`);
  expect(measures.querySelector('a[href="https://www.abs.gov.au/release-calendar/future-releases"]')?.getAttribute('target')).toBe('_blank');
  // Ask is the card's middle row, as drawn, and asks about this figure, naming where it was asked from.
  expect(within(card).getAllByRole('listitem').slice(0, 2).map((row) => row.textContent)).toEqual([expect.stringContaining('In the Chart Pack'), 'Ask Lyra about inflation']);
  const heard = vi.fn();
  window.addEventListener(OPEN_LAUNCHER_EVENT, heard);
  fireEvent.click(within(card).getByRole('button', { name: 'Ask Lyra about inflation' }));
  window.removeEventListener(OPEN_LAUNCHER_EVENT, heard);
  expect((heard.mock.calls[0]?.[0] as CustomEvent).detail).toEqual({ slot: 'chat', ask: { question: 'What is the latest on inflation in Australia?', card: 'Economy', about: 'inflation' } });
});

it('keeps the verdict as one line, and its answer, related figures and sources one tap down, each related figure opening its own page', () => {
  const read = readEconomy(JUNE_2026);
  render(<EconomyFigure read={read} id="unemployment" today="2026-12-18" />);
  const jobs = read.questions.find((q) => q.indicators.some((i) => i.id === 'unemployment'))!;
  const fold = screen.getByText('What this means').closest('details')!;
  expect(fold.open).toBe(false);
  expect(fold.textContent).toContain(jobs.answer);
  expect(fold.textContent).toContain('What this cannot tell you');
  expect(fold.textContent).toContain('Where these numbers come from');
  const rows = [...fold.querySelectorAll('a[href^="/economy/"]')].map((a) => a.getAttribute('href'));
  expect(rows).toEqual(jobs.indicators.filter((i) => i.id !== 'unemployment').map((i) => `/economy/${i.id}`));
});

it('says the cash rate is the month\'s average, on its label, in its parts and in the digest', () => {
  // The digest compares two readings, so this one needs its month before.
  const history = [{ period: '2026-09', value: 4.36 }, { period: '2026-10', value: 4.6 }];
  const read = readEconomy(JUNE_2026.map((i) => i.id === 'cashRate' ? { ...i, history } : i));
  const one = render(<EconomyFigure read={read} id="cashRate" today="2026-12-18" />);
  expect(screen.getByText('Cash rate · Oct 2026 average')).toBeTruthy();
  const parts = within(screen.getByRole('region', { name: 'The parts' })).getAllByRole('listitem').map((row) => row.textContent);
  expect(parts).toEqual(['Monthly average4.60%', 'Next figuresRBA · 9 Feb 2027']);
  expect(screen.getByRole('button', { name: 'Ask Lyra about the cash rate' })).toBeTruthy();
  one.unmount();
  render(<EconomyReport read={read} today="2026-12-18" />);
  const digest = within(screen.getByRole('region', { name: 'What changed since the last figures' }));
  expect(digest.getByText('Average cash rate rose to 4.60%, from 4.36%.')).toBeTruthy();
  expect(digest.getByText('RBA monthly average · Oct')).toBeTruthy();
  // The RBA's chart of that name draws its target, which this is not.
  expect(document.body.textContent).not.toContain('Cash Rate Target');
});

it.each([
  ['cpi', 'cpiTrimmed', 'Trimmed mean'],
  ['gdpPerCapita', 'population', 'Population'],
  ['jobsGrowth', 'hoursWorked', 'Hours worked'],
])('says in the detail of %s that its companion %s did not load, since it has no tile of its own', (id, companion, label) => {
  const read = readEconomy(JUNE_2026.map((i) => i.id === companion ? indicator(companion, { provenance: 'unavailable' }) : i));
  render(<EconomyFigure read={read} id={id} today="2027-02-11" />);
  const rows = within(screen.getByRole('region', { name: 'The parts' })).getAllByRole('listitem').map((row) => row.textContent);
  // The figure itself loaded and is still drawn; the companion's row says what is missing and why.
  expect(rows).toContain(`${label}Not availableABS figure did not load. Tried 11 Feb.`);
  // Nothing on the page starts a line with a figure for it, as the headline's note does when it loaded.
  expect(screen.queryByText(new RegExp(`^${label} [+-]?\\d`))).toBeNull();
});

it('names a figure that could not be fetched, and says so when nothing could be', () => {
  const read = readEconomy(JUNE_2026.map((i) => i.id === 'cashRate' ? indicator('cashRate', { provenance: 'unavailable' }) : i));
  const one = render(<EconomyFigure read={read} id="cashRate" today="2027-02-11" />);
  // The figure's own block comes first; its related figures, one tap down, name it again.
  const block = screen.getAllByText('Not available')[0].parentElement!;
  expect(block.firstElementChild?.textContent).toBe('Cash rate');
  expect(block.textContent).toContain('RBA table did not load. Tried 11 Feb.');
  // The next release date does not depend on this one having loaded.
  const parts = screen.getByRole('region', { name: 'The parts' });
  expect(within(parts).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['Next cash rate decisionRBA · 23 Mar 2027']);
  one.unmount();
  // Only its companion is left above the date, so the row says whose date it is.
  const person = readEconomy(JUNE_2026.map((i) => i.id === 'gdpPerCapita' ? indicator('gdpPerCapita', { provenance: 'unavailable' }) : i));
  const two = render(<EconomyFigure read={person} id="gdpPerCapita" today="2026-12-18" />);
  const rows = within(screen.getByRole('region', { name: 'The parts' })).getAllByRole('listitem').map((row) => row.textContent);
  expect(rows[0]).toContain('Population');
  expect(rows[1]).toMatch(/^Next GDP per person figuresABS · /);
  two.unmount();
  render(<EconomyFigure read={readEconomy([])} id="cpi" />);
  expect(screen.getByText('No official figures available')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});
