// @vitest-environment jsdom
/**
 * /calendar as explore-calendar.html draws it (walk of 20 Dec, row 112): All first, a week, a card for each day
 * with plain rows, one source line; and an event opened in plain words with the rest one tap deeper.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CalendarView } from '@/components/calendar/CalendarView';
import type { CalendarEvent } from '@/lib/calendar';
import type { SignalRow } from '@/types/scanner';

afterEach(cleanup);

const FINNHUB = { name: 'Finnhub earnings and economic calendar', url: 'https://finnhub.io/docs/api/earnings-calendar', readAt: '2026-12-18T22:10:00Z' };
const RBA = { name: 'RBA published schedule', url: 'https://www.rba.gov.au/schedules-events/', readAt: '2026-12-07T00:00:00Z', dayOnly: true };
const events: CalendarEvent[] = [
  { id: 'e1', date: '2026-12-21', type: 'earnings', ticker: 'ADBE', title: 'ADBE Earnings', importance: 'high', source: FINNHUB },
  { id: 'rba-minutes-2026-12-22', date: '2026-12-22', type: 'macro', ticker: null, title: 'RBA Board Minutes (11:30am Sydney)', importance: 'medium', source: RBA,
    description: 'Minutes of the 08 Dec 2026 Monetary Policy Board meeting publish at 11:30am Sydney time. rba.gov.au/monetary-policy/rba-board-minutes. Source: RBA published schedule.' },
];
const signals = [{ symbol: 'ADBE', companyName: 'Adobe', status: 'strong_setup', score: 81, scoredDay: '2026-12-18' }] as unknown as SignalRow[];
const names = { ADBE: { company: 'Adobe', group: 'Software' } };
const view = (over: Partial<Parameters<typeof CalendarView>[0]> = {}) => render(
  <CalendarView signals={signals} names={names} events={events} source="live" updatedAt="2026-12-18T22:10:00.000Z" todayIso="2026-12-19" zone="Australia/Sydney" ownSymbols={['ADBE']} watchSymbols={['ADBE']} holdingSymbols={[]} {...over} />,
);
const words = (el: Element) => el.textContent!.replace(/\s+/g, ' ');

describe('/calendar', () => {
  it('opens on All, with the kinds and More after it, and no month switch among the chips', () => {
    view();
    const chips = within(screen.getByRole('group', { name: 'Calendar filters' })).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(['All', 'My names', 'Earnings', 'Economy', 'Listings', 'More']);
    expect(chips.map((chip) => chip.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false']);
  });

  it('draws a company date as ticker, company and kind, and an economy date with who announces it and the reader\'s time', () => {
    view();
    const monday = screen.getByRole('region', { name: 'Mon 21 Dec' });
    expect(words(within(monday).getByRole('button', { name: /^ADBE/ }))).toContain('ADBEAdobe · SoftwareEarnings');
    const tuesday = screen.getByRole('region', { name: 'Tue 22 Dec' });
    expect(words(tuesday)).toContain('RBA Board Minutes');
    expect(words(tuesday)).toContain('Economy · Reserve Bank');
    expect(words(tuesday)).toContain('11:30am Sydney');
    // Importance waits in the opened event.
    for (const day of [monday, tuesday]) expect(words(day)).not.toMatch(/\b(high|medium|low)\b/i);
  });

  it('ends on one source line: where the newest read came from, the day in the reader\'s zone, and How it works', () => {
    const { container } = view();
    expect(words(container)).toContain('Finnhub calendar, read Sat 19 Dec, and published schedules · How it works');
  });

  it('names the source of the rows listed, never of a row it left out', () => {
    // A company Lyra cannot name is left out, so only the RBA's own schedule is on the page.
    const unnamed: CalendarEvent = { id: 'x1', date: '2026-12-21', type: 'earnings', ticker: 'AIMUF', title: 'AIMUF Earnings', importance: 'low', source: FINNHUB };
    const { container } = view({ events: [unnamed, events[1]!] });
    expect(words(container)).not.toContain('AIMUF');
    expect(words(container)).toContain('RBA published schedule, checked Mon 7 Dec · How it works');
    expect(words(container)).not.toContain('Finnhub');
  });

  it('keeps the risk alert in one closed row after the days', () => {
    const { container } = view();
    const alert = screen.getByText('Event Risk Alert').closest('details')!;
    expect(alert.open).toBe(false);
    expect(words(alert)).toContain('1 active setup has an event within 7 days');
    const text = words(container);
    expect(text.indexOf('Tue 22 Dec')).toBeLessThan(text.indexOf('Event Risk Alert'));
  });

  it('names each day above its card, not inside it', () => {
    view();
    const monday = screen.getByRole('region', { name: 'Mon 21 Dec' });
    const label = screen.getByRole('heading', { name: 'Mon 21 Dec' });
    expect(monday.contains(label)).toBe(false);
    expect(label.compareDocumentPosition(monday) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('lists the kinds in the Show sheet in the render\'s order, with Listings last', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getAllByRole('radio').map((choice) => words(choice.closest('label') ?? choice).trim())).toEqual(
      ['All event types', 'Earnings', 'Economy', 'Conferences', 'Product launches', 'Investor days', 'Options expiry', 'Listings'],
    );
  });

  it('says in the render\'s words when My names alone has nothing, and Show all events brings every date back', () => {
    // Only another name's report is coming: a date with no ticker belongs to everyone and would stay listed.
    view({ ownSymbols: ['MSFT'], watchSymbols: ['MSFT'], events: [events[0]!] });
    fireEvent.click(screen.getByRole('button', { name: 'My names' }));
    expect(screen.queryByRole('region', { name: 'Mon 21 Dec' })).toBeNull();
    expect(screen.getByText('Nothing in the next 30 days')).toBeTruthy();
    expect(screen.getByText('None of your names has a dated event.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show all names' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all events' }));
    expect(screen.getByRole('button', { name: 'My names' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('region', { name: 'Mon 21 Dec' })).toBeTruthy();
  });
});

describe('an event opened', () => {
  const opened = (name: RegExp) => {
    view();
    fireEvent.click(screen.getByRole('button', { name }));
    return document.querySelector<HTMLElement>('[role="dialog"]')!;
  };

  it('titles a report by its company, with When, the score and the reader\'s book, and one gradient Open', () => {
    const dialog = opened(/^ADBE/);
    expect(dialog.getAttribute('aria-label')).toBe('Adobe earnings');
    const text = words(dialog);
    expect(text).toContain('ADBE · Adobe · Software');
    expect(text).toContain('WhenMon 21 DecIn 2 days · Time not supplied');
    expect(text).toContain('Score at last scan81At the Fri 18 Dec close');
    expect(text).toContain('In your bookOn your watchlist');
    // The stored row has no quarter, so none is shown.
    expect(text).not.toContain('Quarter');
    const gradients = dialog.querySelectorAll('[class*="lyra-brand-gradient"]');
    expect([...gradients].map((link) => link.textContent!.trim())).toEqual(['Open ADBE']);
    // Open is words alone, as drawn, and goes to the name's page.
    expect(gradients[0]!.querySelector('svg')).toBeNull();
    expect(gradients[0]!.getAttribute('href')).toBe('/tickers/ADBE');
    const more = within(dialog).getByText('How much it matters').closest('details')!;
    expect(more.open).toBe(false);
    expect(words(more)).toContain('ImportanceHigh');
    expect(words(more)).toContain('Event riskElevated');
  });

  it('opens as its own view: Back in place of Close, and Back returns to the list', () => {
    // Found by their labels: a role lookup trips jsdom on the open drawer's styles.
    const dialog = opened(/^ADBE/);
    expect(dialog.querySelector('button[aria-label="Close"]')).toBeNull();
    expect(dialog.querySelector('h2')?.textContent).toBe('Adobe earnings');
    fireEvent.click(dialog.querySelector('button[aria-label="Back"]')!);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(screen.getByRole('region', { name: 'Mon 21 Dec' })).toBeTruthy();
  });

  it('ends on one source line in the render\'s words, with the link to the source and its read time one tap deeper', () => {
    const dialog = opened(/^ADBE/);
    const line = within(dialog).getByText('How it works').closest('p')!;
    expect(words(line)).toBe('Finnhub earnings calendar · How it works');
    const where = within(dialog).getByText('Where this date is from').closest('details')!;
    expect(where.open).toBe(false);
    expect(where.querySelector('a[target="_blank"]')?.getAttribute('href')).toBe('https://finnhub.io/docs/api/earnings-calendar');
    expect(words(where)).toContain('Source: Finnhub earnings and economic calendar');
    // Nowhere else in the opened event: the stored source is linked once.
    expect(dialog.querySelectorAll('a[target="_blank"]')).toHaveLength(1);
  });

  it('says an economy date once: no web address in its words, one source, and How it works', () => {
    const text = words(opened(/^RBA Board Minutes/));
    expect(text).toContain('Economy · Reserve Bank');
    expect(text).toContain('Minutes of the 08 Dec 2026 Monetary Policy Board meeting');
    expect(text).not.toMatch(/rba\.gov\.au/);
    expect(text.match(/Source:/g)).toHaveLength(1);
    expect(document.querySelectorAll('[role="dialog"] a[target="_blank"]')).toHaveLength(1);
    expect(text).toContain('How it works');
  });
});
