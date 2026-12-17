// @vitest-environment jsdom
/**
 * The Practice: Track Record mockup: one figure first with what it rests on, each holding period as a
 * row with its rate and count, how a result is counted behind one row, one source line; and a plain
 * "Not measured yet" with no figure where there is no history.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import { TrackRecordView } from '@/components/track-record/TrackRecordView';
import { aggregateTrackRecord, type OutcomeRow } from '@/lib/track-record';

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

describe('Track record uplift', () => {
  it('leads with one figure and what it rests on, then each holding period as a row', async () => {
    const rows = [...Array.from({ length: 30 }, (_, i) => row('strong_setup', i < 18 ? 3 : -2)), ...Array.from({ length: 25 }, () => row('watchlist_setup', 1))];
    reply({ ...aggregateTrackRecord(rows), window: { from: '2026-06-03', to: today } });
    render(<TrackRecordView />);
    const headline = await screen.findByRole('group', { name: '20-day performance' });
    expect(headline.textContent).toContain('60%');
    expect(headline.textContent).toContain('Based on 30 measured signals.');
    expect(screen.getByText(`55 signals recorded, 2026-06-03 to ${today}.`)).toBeTruthy();
    const strong = screen.getByRole('list', { name: 'Strong setup by how long you wait' });
    const periods = within(strong).getAllByRole('listitem');
    expect(periods.map((li) => li.querySelector('span span')?.textContent)).toEqual(['1 day', '5 days', '20 days', '60 days']);
    expect(periods[2].textContent).toContain('60%');
    expect(periods[2].textContent).toContain('after 20 trading days, 30 setups');
    expect(periods[3].textContent).toContain('Not measured yet');
    expect(periods[3].textContent).not.toMatch(/%/);
    // How a result is counted is one closed row; the page ends on one source line.
    const how = screen.getByText('How a result is counted').closest('details') as HTMLDetailsElement;
    expect(how.open).toBe(false);
    expect(how.textContent).toContain('more than 0.3% above');
    expect(screen.getByText(/Counted by code from closing prices\./)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/How Lyra measures results|Nothing here is financial advice|What this means/);
  });

  it('says "Not measured yet" with no figure when there is no history, and that none is connected in demo', async () => {
    reply({ demo: true, provenance: 'empty', totalOutcomes: 0, signalTypes: [], groups: [], window: null });
    render(<TrackRecordView />);
    expect(await screen.findByText('Not measured yet.')).toBeTruthy();
    expect(screen.getByText('Lyra shows a figure once enough signals have run their course.')).toBeTruthy();
    expect(screen.getByText(/No outcome history is connected here\./)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\d+%|Running in demo mode/);
  });

  it('marks a demo reply that carries figures as a sample', async () => {
    const rows = Array.from({ length: 25 }, () => row('strong_setup', 3));
    reply({ demo: true, ...aggregateTrackRecord(rows), window: { from: '2026-06-03', to: today } });
    render(<TrackRecordView />);
    const basis = await screen.findByText(`25 signals recorded, 2026-06-03 to ${today}.`);
    expect(basis.parentElement?.querySelector('[data-mark="sample"]')?.textContent).toBe('Sample');
    // The headline figure is never drawn from a demo reply.
    expect(screen.queryByRole('group', { name: '20-day performance' })).toBeNull();
  });

  it('gives a thin holding period inside a large group its count and no rate, average or middle', async () => {
    // 40 Strong signals, but only 2 followed for 20 days, both up: that must never read as 100%.
    const rows = [
      ...Array.from({ length: 2 }, () => row('strong_setup', 4)),
      ...Array.from({ length: 38 }, () => row('strong_setup', null)),
    ];
    reply({ ...aggregateTrackRecord(rows), window: { from: '2026-06-03', to: today } });
    render(<TrackRecordView />);
    const strong = await screen.findByRole('list', { name: 'Strong setup by how long you wait' });
    const periods = within(strong).getAllByRole('listitem');
    expect(periods[2].textContent).toContain('after 20 trading days, 2 setups');
    expect(periods[2].textContent).toContain('Too few to read yet.');
    expect(periods[2].textContent).not.toMatch(/%|avg|med/);
    // The well-measured rows of the same group keep their rate.
    expect(periods[0].textContent).toContain('100%');
    expect(periods[0].textContent).toContain('after 1 trading day, 40 setups');
    // And the headline, which rests on the 20-day row, is not drawn from 2 results.
    expect(screen.queryByRole('group', { name: '20-day performance' })).toBeNull();
  });

  it('says it could not load, and offers Try again', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    render(<TrackRecordView />);
    expect(await screen.findByText('Could not load the track record right now.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
