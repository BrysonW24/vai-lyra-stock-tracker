// @vitest-environment jsdom
/**
 * /usage drawn as account-usage-v3.html: one figure over a dot a day, four tiles, one list of pages with bars, and
 * Clear behind a sheet. Layout only: every page stays one tap away and Clear still clears.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UsageDashboard } from '@/components/UsageDashboard';
import { emptyUsage, recordSession, recordVisit, recordAiRequest } from '@/lib/usage';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const NOW = '2026-12-02T01:00:00.000Z';
const PAGES: Array<[string, number]> = [
  ['/', 41],
  ['/watchlist', 22],
  ['/portfolio', 17],
  ['/ask', 9],
  ['/radar', 5],
  ['/flows', 2],
];

function seed() {
  let rec = recordSession(recordSession(emptyUsage(NOW), NOW), NOW);
  rec = recordAiRequest(rec, NOW);
  for (const [surface, times] of PAGES) for (let i = 0; i < times; i += 1) rec = recordVisit(rec, surface, 60_000, NOW);
  window.localStorage.setItem('lyra.usage.v1', JSON.stringify(rec));
}

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

describe('/usage layout (account-usage.html)', () => {
  it('says the record could not be read, not that there is no activity, and reads again on Try again', async () => {
    window.localStorage.setItem('lyra.usage.v1', '{not a record');
    render(<UsageDashboard />);
    expect(await screen.findByText('Your activity could not be read')).toBeTruthy();
    expect(screen.queryByText('No activity yet')).toBeNull();
    seed();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect((await screen.findByRole('region', { name: 'Time on Lyra' })).textContent).toContain('1h 36m');
  });

  it('still says No activity yet for a browser with nothing kept', async () => {
    render(<UsageDashboard />);
    expect(await screen.findByText('No activity yet')).toBeTruthy();
    expect(screen.queryByText('Your activity could not be read')).toBeNull();
  });

  it('leads with one figure and the date it counts from, then four tiles', async () => {
    seed();
    render(<UsageDashboard />);
    const figure = await screen.findByRole('region', { name: 'Time on Lyra' });
    expect(figure.textContent).toContain('1h 36m');
    expect(figure.textContent).toContain('Since 2 Dec, on this device');
    const counts = screen.getByRole('region', { name: 'Your counts' });
    const names = within(counts).getAllByRole('listitem').map((row) => row.textContent);
    expect(names[0]).toMatch(/^Sessions2/);
    expect(names.slice(1).map((name) => name?.replace(/[\d.]+.*$/, ''))).toEqual(['Average session', 'Questions asked', 'Pages used']);
  });

  it('lists four pages with bars against the most used, and opens the rest with See all', async () => {
    seed();
    render(<UsageDashboard />);
    const list = await screen.findByRole('region', { name: 'Pages you use most' });
    let rows = within(list).getAllByRole('link');
    expect(rows).toHaveLength(4);
    expect(rows[0].textContent).toContain('41 visits');
    expect(rows[1].textContent).toContain('22 visits');
    const bars = rows.map((row) => (row.querySelector('[aria-hidden] > span') as HTMLElement).style.width);
    expect(bars).toEqual(['100%', '54%', '41%', '22%']);
    // As drawn: tall rows (52px, 8px above and below) and an 8px meter on the well, not on the line colour.
    for (const row of rows) {
      expect(row.className).toContain('min-h-[52px]');
      expect(row.className).toContain('py-[8px]');
      const meter = row.querySelector('[aria-hidden]') as HTMLElement;
      expect(meter.className).toContain('h-[8px]');
      expect(meter.className).toContain('bg-well');
    }
    fireEvent.click(within(list).getByRole('button', { name: 'See all 6' }));
    rows = within(list).getAllByRole('link');
    expect(rows).toHaveLength(6);
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/', '/watchlist', '/portfolio', '/ask', '/radar', '/flows']);
    fireEvent.click(within(list).getByRole('button', { name: 'Show fewer' }));
    expect(within(list).getAllByRole('link')).toHaveLength(4);
  });

  it('draws a dot for each day since the count began, filled on a day Lyra was opened', async () => {
    const day = 24 * 60 * 60 * 1000;
    const back = (days: number) => new Date(Date.now() - days * day).toISOString();
    let rec = recordSession(emptyUsage(back(4)), back(4));
    rec = recordSession(recordSession(rec, back(2)), back(0));
    window.localStorage.setItem('lyra.usage.v1', JSON.stringify(rec));
    render(<UsageDashboard />);
    const figure = await screen.findByRole('region', { name: 'Time on Lyra' });
    expect([...figure.querySelectorAll<HTMLElement>('[data-day]')].map((dot) => dot.dataset.opened)).toEqual(['true', 'false', 'true', 'false', 'true']);
    expect(within(figure).getByText('Opened on 3 of 5 days')).toBeTruthy();
    expect(within(figure).getByText('Today')).toBeTruthy();
  });

  it('asks before clearing, keeps everything on Keep it, and starts again from zero on Clear', async () => {
    seed();
    render(<UsageDashboard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Clear my activity' }));
    const sheet = screen.getByRole('dialog', { name: 'Clear your activity?' });
    expect(sheet.textContent?.replace(/\s+/g, ' ')).toContain('The counts start again from zero.');
    expect(sheet.textContent?.replace(/\s+/g, ' ')).toContain('Your holdings and watchlist are not touched.');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.localStorage.getItem('lyra.usage.v1')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear my activity' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear my activity' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('No activity yet')).toBeTruthy();
  });

  it('shows the kit empty state with one way home, and the source line', async () => {
    render(<UsageDashboard />);
    const empty = await screen.findByRole('region', { name: 'No activity yet' });
    // The drawn tile holds a clock: this page counts time.
    expect(empty.querySelector('svg.lucide-clock')).toBeTruthy();
    expect(within(empty).getByRole('link', { name: 'Go to Home' }).getAttribute('href')).toBe('/');
    expect(screen.queryByRole('button', { name: 'Clear my activity' })).toBeNull();
    expect(screen.getByText(/Kept in this browser, never sent/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/account/how-it-works');
  });
});
