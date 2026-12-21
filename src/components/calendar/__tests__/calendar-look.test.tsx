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
const signals = [{ symbol: 'ADBE', companyName: 'Adobe', status: 'strong_setup', score: 81 }] as unknown as SignalRow[];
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
    expect(words(container)).toContain('Finnhub calendar, read Sat 19 Dec · How it works');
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
    expect(text).toContain('Score at last scan81');
    expect(text).toContain('In your bookOn your watchlist');
    // The stored row has no quarter, so none is shown.
    expect(text).not.toContain('Quarter');
    const gradients = dialog.querySelectorAll('[class*="lyra-brand-gradient"]');
    expect([...gradients].map((link) => link.textContent!.trim())).toEqual(['Open ADBE']);
    const more = within(dialog).getByText('How much it matters').closest('details')!;
    expect(more.open).toBe(false);
    expect(words(more)).toContain('ImportanceHigh');
    expect(words(more)).toContain('Event riskElevated');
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
