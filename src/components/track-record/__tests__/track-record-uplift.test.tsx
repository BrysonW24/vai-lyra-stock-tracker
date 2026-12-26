// @vitest-environment jsdom
/**
 * The Practice: Track Record mockup: one figure first with how many signals it rests on and since when,
 * each holding period as a row with its rate and count, results by score band behind one row, Share,
 * one source line linking to how a win is counted; and a plain "Not measured yet" with no figure where
 * there is no history.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import { HowLyraWorks } from '@/components/HowLyraWorks';
import { TrackRecordView } from '@/components/track-record/TrackRecordView';
import { aggregateTrackRecord, dayWords, type OutcomeRow } from '@/lib/track-record';
import { NAV_ITEMS } from '@/lib/nav-pages';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const row = (status: string, r20: number | null): OutcomeRow => ({
  signal_type: 'momentum_recovery',
  signal_status: status,
  return_1d: 1,
  return_5d: 2,
  return_20d: r20,
  return_60d: null,
  signal_candle_time: new Date().toISOString(),
});

const reply = (body: object) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, ...body }))));
const today = new Date().toISOString().slice(0, 10);
const byWaiting = () => screen.getByRole('list', { name: 'Strong setups by how long you wait' });
const rowsOf = (list: HTMLElement) => within(list).getAllByRole('listitem');

const dated = (status: string, day: string): OutcomeRow => ({ ...row(status, 3), signal_candle_time: `${day}T15:00:00Z` });

describe('Measured since', () => {
  const strong = Array.from({ length: 25 }, (_, i) => dated('strong_setup', `2026-07-${String(i + 1).padStart(2, '0')}`));
  // A watchlist setup from before any strong one: the record's first signal, not the figure's.
  const watch = Array.from({ length: 25 }, () => dated('watchlist_setup', '2026-06-03'));

  it('is the day of the first strong setup the figure counts', async () => {
    reply({ ...aggregateTrackRecord([...strong, ...watch]), window: { from: '2026-06-03', to: today } });
    render(<TrackRecordView />);
    const headline = await screen.findByRole('group', { name: '20-day performance' });
    expect(headline.textContent).toContain('Measured since 1 Jul 2026.');
  });

  it('falls back to the record\'s first signal for a reply cached before bands carried their oldest date', async () => {
    const record = aggregateTrackRecord([...strong, ...watch]);
    const cached = { ...record, groups: record.groups.map(({ oldest: _oldest, ...group }) => group) };
    reply({ ...cached, window: { from: '2026-06-03', to: today } });
    render(<TrackRecordView />);
    const headline = await screen.findByRole('group', { name: '20-day performance' });
    expect(headline.textContent).toContain('Measured since 3 Jun 2026.');
  });
});

describe('Track record uplift', () => {
  it('keeps the win rate and what it rests on one tap down, then each holding period as a row', async () => {
    const rows = [...Array.from({ length: 30 }, (_, i) => row('strong_setup', i < 18 ? 3 : -2)), ...Array.from({ length: 25 }, () => row('watchlist_setup', 1))];
    reply({ ...aggregateTrackRecord(rows), window: { from: '2026-06-03', to: today } });
    render(<TrackRecordView />);
    const headline = await screen.findByRole('group', { name: '20-day performance' });
    // One name for the page, the menu's own, with what it holds under it.
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Track Record');
    expect(NAV_ITEMS.find((item) => item.href === '/track-record')!.label).toBe('Track Record');
    expect(screen.getByText('How past signals did')).toBeTruthy();
    expect(headline.textContent).toContain('Strong setups above costs after 20 days');
    expect(headline.textContent).toContain('60%');
    expect(headline.textContent).toContain('of 30');
    expect(headline.textContent).not.toContain('signals');
    // Since the first Strong setup it counts (every row here is today's), not the record's first signal.
    expect(headline.textContent).toContain(`Measured since ${dayWords(today)}.`);
    expect(headline.textContent).not.toContain('3 Jun 2026');
    // The rate is not the page's first figure: it is inside a closed row, whose own line says it.
    const rose = screen.getByText('How often Strong setups rose').closest('details') as HTMLDetailsElement;
    expect(rose.open).toBe(false);
    expect(rose.contains(headline)).toBe(true);
    expect(within(rose.querySelector('summary') as HTMLElement).getByText('60% after 20 days')).toBeTruthy();
    const periods = rowsOf(byWaiting());
    expect(periods.map((li) => within(li).getByText(/^\d+ days?$/).textContent)).toEqual(['1 day', '5 days', '20 days', '60 days']);
    expect(periods[2].textContent).toContain('60%');
    expect(periods[2].textContent).toContain('30 setups');
    expect(periods[3].textContent).toContain('Not measured yet');
    expect(periods[3].textContent).not.toMatch(/%/);
    // Results by score band are one closed row, with the record's size, dates, average and middle.
    const bands = screen.getByText('By score band').closest('details') as HTMLDetailsElement;
    expect(bands.open).toBe(false);
    expect(within(bands).getByText(`55 signals recorded, 3 Jun 2026 to ${dayWords(today)}.`)).toBeTruthy();
    const strongBand = within(bands).getByRole('list', { name: 'Strong setup by how long you wait' });
    expect(rowsOf(strongBand)[2].textContent).toContain('30 setups · average +1.0% · middle +3.0%');
    expect(within(bands).getByRole('list', { name: 'Forming by how long you wait' })).toBeTruthy();
    // One source line, linking to how a win is counted.
    const source = screen.getByText(/^Measured on Yahoo Finance prices, and past results do not predict the next one\./);
    expect(source.closest('p')?.querySelector('a')?.getAttribute('href')).toBe('/account/how-it-works#track-record');
    expect(document.body.textContent).not.toMatch(/How a result is counted|Based on|How Lyra measures results|Nothing here is financial advice|What this means/);
  });

  it('counts a win in How it works, where the source line points', () => {
    render(<HowLyraWorks />);
    const rules = document.getElementById('track-record');
    expect(rules?.textContent).toContain('more than 0.3% above that price');
    expect(rules?.textContent).toContain('trading days');
    expect(rules?.textContent).toContain('Under 20 results, it shows how many rose and no rate.');
    expect(rules?.textContent).toContain('"Measured since" is the day of the first strong setup it counts.');
    // The worker measures from the close of the hour the signal fired, not the day's close.
    expect(rules?.textContent).toContain('from the price at the close of the hour it fired');
  });

  it('says the count restarted, not "Not measured yet", when signals are on record but no group is', async () => {
    // Signals on record but no group: the score has changed and the count restarted. "Not measured yet" would be wrong.
    reply({ ...aggregateTrackRecord([row('strong_setup', 3)]), groups: [], window: { from: '2026-06-03', to: today } });
    render(<TrackRecordView />);
    expect(await screen.findByText('No results since the score last changed.')).toBeTruthy();
    expect(screen.queryByText('Not measured yet.')).toBeNull();
  });

  it('says "Not measured yet" with no figure when there is no history, and that none is connected in Solo', async () => {
    reply({ demo: true, provenance: 'empty', totalOutcomes: 0, signalTypes: [], groups: [], window: null });
    render(<TrackRecordView />);
    expect(await screen.findByText('Not measured yet.')).toBeTruthy();
    expect(screen.getByText(/Solo has no outcome history connected\./)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\d+%|Running in demo mode/);
  });

  it('marks a demo reply that carries figures as a sample', async () => {
    const rows = Array.from({ length: 25 }, () => row('strong_setup', 3));
    reply({ demo: true, ...aggregateTrackRecord(rows), window: { from: '2026-06-03', to: today } });
    render(<TrackRecordView />);
    const basis = await screen.findByText(`25 signals recorded, 3 Jun 2026 to ${dayWords(today)}.`);
    expect(basis.parentElement?.querySelector('[data-mark="sample"]')?.textContent).toBe('Sample');
    // The figures on the page itself are never drawn from a demo reply.
    expect(screen.queryByRole('group', { name: '20-day performance' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Strong setups by how long you wait' })).toBeNull();
  });

  it('gives a thin holding period inside a large group its count and no rate, average or middle', async () => {
    // 40 Strong signals, but only 2 followed for 20 days, both up: that must never read as 100%.
    const rows = [
      ...Array.from({ length: 2 }, () => row('strong_setup', 4)),
      ...Array.from({ length: 38 }, () => row('strong_setup', null)),
    ];
    reply({ ...aggregateTrackRecord(rows), window: { from: '2026-06-03', to: today } });
    render(<TrackRecordView />);
    await screen.findByRole('list', { name: 'Strong setups by how long you wait' });
    const periods = rowsOf(byWaiting());
    expect(periods[2].textContent).toContain('2 of 2 rose above costs');
    expect(periods[2].textContent).not.toMatch(/%/);
    const band = rowsOf(screen.getByRole('list', { name: 'Strong setup by how long you wait' }));
    expect(band[2].textContent).toContain('2 of 2 rose above costs');
    expect(band[2].textContent).not.toMatch(/%|average|middle/);
    // The well-measured rows of the same group keep their rate.
    expect(periods[0].textContent).toContain('100%');
    expect(periods[0].textContent).toContain('40 setups');
    // And the headline, which rests on the 20-day row, is not drawn from 2 results.
    expect(screen.queryByRole('group', { name: '20-day performance' })).toBeNull();
  });

  it('says a handful as its count, "4 of 6", on the closed row and in its band, and never as a rate', async () => {
    // Six Strong setups followed for 20 days: four rose above costs, one rose by less than they cost, one fell.
    const rows = [5, 4, 3, 2, 0.2, -6].map((r20) => row('strong_setup', r20));
    reply({ ...aggregateTrackRecord(rows), window: { from: '2026-06-03', to: today } });
    render(<TrackRecordView />);
    expect((await screen.findByText('How often Strong setups rose')).closest('button, summary, li')?.textContent).toContain('4 of 6 after 20 days');
    const band = screen.getByRole('region', { name: 'Strong setup', hidden: true });
    expect(band.textContent).toContain('After 20 days, 4 of 6 rose above costs.');
    expect(band.textContent).toContain('Under 20 setups, Lyra shows the count and no rate.');
    expect(document.body.textContent).not.toMatch(/67%|66%|too few to read/);
  });

  it('says it could not load, and offers Try again', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    render(<TrackRecordView />);
    expect(await screen.findByText('Could not load the track record.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
