// @vitest-environment jsdom
/** The contracts Home counted this week, shown and marked on the page its tile opens (marks-from-home-v3.html, frames 1 to 5). */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GovAwardsView } from '@/components/gov/GovAwardsView';
import type { GovAward } from '@/lib/gov-awards';
import type { WeekContract, WeekContracts } from '@/lib/new-this-week';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '');
});

const record = (id: string) => `https://www.usaspending.gov/award/${id}`;
const contract = (id: string, symbol: string, awardedOn: string, extra: Partial<WeekContract> = {}): WeekContract => ({
  id: `new-${id}`, agency: 'Department of Veterans Affairs', recipient: `${symbol} INC`, amountUsd: 42e6, amountText: '$42M', awardedOn, description: 'Claims records',
  sourceUrl: record(id), tickers: [symbol], readAt: '2026-12-24T06:34:00Z', ...extra,
});
const week = (contracts: WeekContract[]): WeekContracts => ({ since: '2026-12-17', to: '2026-12-24', readAt: '2026-12-24T06:34:00Z', contracts });
const award = (id: string, url: string): GovAward => ({
  id: `usa-${id}`, region: 'US', kind: 'contract', agency: 'NASA', recipient: 'AMXC INC', tickers: ['AMXC'], theme: 'grid', amount: '$5M', date: '2025-09-24', summary: `Older ${id}`, why: '',
  source: { name: 'USAspending', domain: 'usaspending.gov', url },
});
const older = [award('1', record('1'))];
const card = () => screen.getByRole('region', { name: 'New this week' });
const marks = () => [...document.querySelectorAll('[data-day-mark]')].map((mark) => mark.querySelector('[aria-hidden]')!.textContent);

describe("this week's contracts", () => {
  it('lists each one Home counted, with the day it was signed on the row and on the week line', () => {
    render(<GovAwardsView awards={older} readStatus="complete" companies={{ AAA: 'Alder' }} week={week([contract('A', 'AAA', '2026-12-22'), contract('B', 'BBB', '2026-12-21')])} />);
    expect(within(card()).getByText('2 signed since Thu 17 Dec')).toBeTruthy();
    const rows = within(card()).getAllByRole('button');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain('Claims records');
    expect(rows[0]!.textContent).toContain('AAA · Veterans Affairs');
    expect(rows[0]!.textContent).toContain('US$42M');
    expect(marks()).toEqual(['New · 22 Dec', 'New · 21 Dec']);
    // A screen reader hears what the day is, and the week line in words.
    expect(rows[0]!.textContent).toContain('New, signed Tue 22 Dec');
    expect(within(card()).getByRole('img').getAttribute('aria-label')).toBe('Thu 17 Dec to Thu 24 Dec; Mon 21 Dec: BBB; Tue 22 Dec: AAA');
    // What the list leaves out, and its source with the time it was read.
    expect(card().textContent).toContain('Defence shows about 90 days late.');
    expect(card().querySelector('time')?.getAttribute('datetime')).toBe('2026-12-24T06:34:00Z');
  });

  it('draws one name for a day with more, and counts the others by company', () => {
    render(<GovAwardsView awards={older} readStatus="complete" week={week([contract('A', 'AAA', '2026-12-22'), contract('B', 'BBB', '2026-12-22'), contract('C', 'AAA', '2026-12-22')])} />);
    const line = within(card()).getByRole('img');
    expect(line.textContent).toContain('+1');
    expect(line.getAttribute('aria-label')).toContain('Tue 22 Dec: AAA, BBB');
    expect(within(card()).getAllByRole('button')).toHaveLength(3);
  });

  it('shows five and offers the rest', () => {
    render(<GovAwardsView awards={older} readStatus="complete" week={week(Array.from({ length: 7 }, (_, at) => contract(`N${at}`, `N${at}`, '2026-12-22')))} />);
    expect(card().querySelectorAll('[data-award]')).toHaveLength(5);
    fireEvent.click(within(card()).getByRole('button', { name: 'Show all 7 new' }));
    expect(card().querySelectorAll('[data-award]')).toHaveLength(7);
  });

  it('marks the same contract in the older list, by its record and never by the front page', () => {
    const front = 'https://www.usaspending.gov/';
    render(<GovAwardsView awards={[award('A', record('A')), award('2', front)]} readStatus="complete" week={week([contract('A', 'AAA', '2026-12-22'), contract('F', 'BBB', '2026-12-21', { sourceUrl: front })])} />);
    const list = within(screen.getByRole('region', { name: 'US government awards' })).getAllByRole('button');
    const marked = list.filter((row) => row.querySelector('[data-day-mark]'));
    expect(marked.map((row) => row.dataset.award)).toEqual(['usa-A']);
    expect(marked[0]!.textContent).toContain('New · 22 Dec');
    // It is still one of the older list's count.
    expect(screen.getByText('On record, small companies').parentElement!.textContent).toContain('2');
  });

  it('says none only when it looked, and marks nothing', () => {
    render(<GovAwardsView awards={older} readStatus="complete" week={week([])} />);
    expect(card().textContent).toContain('None since Thu 17 Dec');
    expect(card().textContent).toContain('None of the largest new US contracts went to a company Lyra follows.');
    expect(within(card()).queryAllByRole('button')).toHaveLength(0);
    expect(marks()).toEqual([]);
  });

  it('says a week that did not load, never none, and keeps the older list', () => {
    render(<GovAwardsView awards={older} readStatus="complete" week={null} />);
    expect(within(card()).getByRole('alert').textContent).toContain("This week's contracts did not load");
    expect(card().textContent).toContain('Lyra cannot say if there are any.');
    expect(card().textContent).not.toContain('None');
    expect(within(card()).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(marks()).toEqual([]);
    expect(document.querySelector('[data-award="usa-1"]')).toBeTruthy();
  });

  it("keeps the week when USAspending does not answer for the older list, and says only that list did not load", () => {
    render(<GovAwardsView readStatus="failed" week={week([contract('A', 'AAA', '2026-12-22')])} />);
    expect(marks()).toEqual(['New · 22 Dec']);
    expect(screen.getByRole('alert').textContent).toContain('The small companies did not load.');
    expect(screen.queryByText('Could not load')).toBeNull();
    expect(document.body.textContent).not.toContain('This page did not load.');
    cleanup();
    // With neither, the page says it once.
    render(<GovAwardsView readStatus="failed" week={null} />);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  });

  it('opens one with its record, its day and its stock, and Back returns to its row', async () => {
    render(<GovAwardsView awards={older} readStatus="complete" companies={{ AAA: 'Alder' }} stockPages={['AAA']} week={week([contract('A', 'AAA', '2026-12-22'), contract('B', 'BBB', '2026-12-21')])} />);
    const row = () => document.querySelector<HTMLElement>('[data-award="new-A"]')!;
    fireEvent.click(row());
    const view = screen.getByRole('group', { name: 'Claims records' });
    expect(view.textContent).toContain('AAA · Alder');
    expect(view.textContent).toContain('Committed so far · signed Tue 22 Dec 2026');
    expect(view.textContent).toContain('Department of Veterans Affairs');
    expect(marks()).toEqual(['New · 22 Dec']);
    expect(view.querySelector('a[href="/tickers/AAA"]')?.textContent).toContain('Open the stock');
    expect(view.querySelector('a[data-source-link="link"]')?.getAttribute('href')).toBe(record('A'));
    expect(screen.queryByRole('region', { name: 'New this week' })).toBeNull();
    fireEvent.click(within(view).getByRole('button', { name: 'Back' }));
    expect(document.activeElement).toBe(row());
    await waitFor(() => expect(window.history.state).toBeNull());
    // No stock page, no way to one.
    fireEvent.click(document.querySelector<HTMLElement>('[data-award="new-B"]')!);
    expect(document.querySelector('a[href^="/tickers/"]')).toBeNull();
  });

  it('has no card where the week was not asked for', () => {
    render(<GovAwardsView awards={older} readStatus="complete" />);
    expect(screen.queryByRole('region', { name: 'New this week' })).toBeNull();
  });
});
