// @vitest-environment jsdom
/**
 * "Every signal and what happened" on the track record: a row that reads the list only when it is opened,
 * shows each signal with what each holding period returned, says when the list is shorter than the count of
 * every signal recorded, and carries on a page at a time.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

const outcome = (status: string, r20: number): OutcomeRow => ({
  signal_type: 'momentum_recovery', signal_status: status, return_1d: 1, return_5d: 2, return_20d: r20, return_60d: null, signal_candle_time: new Date().toISOString(),
});
// 55 signals recorded: 30 strong and 25 watchlist.
const record = aggregateTrackRecord([...Array.from({ length: 30 }, (_, i) => outcome('strong_setup', i < 18 ? 3 : -2)), ...Array.from({ length: 25 }, () => outcome('watchlist_setup', 1))]);
const today = new Date().toISOString().slice(0, 10);
const YEAR = new Date().getFullYear();

const signal = (id: string, symbol: string, over: object = {}) => ({
  id, symbol, company: symbol === 'NVDA' ? 'NVIDIA' : null, time: `${YEAR}-06-10T19:00:00Z`, timeLocal: 'Wed 10 Jun 15:00 New York', band: 'strong_setup', score: 78.4, entryPrice: 120,
  periods: [{ horizon: '1d', returnPct: 0.4, win: true }, { horizon: '5d', returnPct: -1.2, win: false }, { horizon: '20d', returnPct: null, win: null }, { horizon: '60d', returnPct: null, win: null }],
  ...over,
});

const FIRST = '/api/track-record/signals?limit=50';
const SECOND = '/api/track-record/signals?limit=50&cursor=next-1';
const page = (rows: object[], total: number, nextCursor: string | null = null) => ({ ok: true, provenance: 'measured', total, rows, nextCursor });

const asked: string[] = [];
/** The track record, plus the list's pages by address. A number is a failed read with that status. */
function serve(pages: Record<string, object | number>, recordExtra: object = {}) {
  asked.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    if (url === '/api/track-record') return Response.json({ ok: true, ...record, window: { from: '2026-06-03', to: today }, ...recordExtra });
    const reply = pages[url];
    if (reply === undefined) return new Response('{}', { status: 404 });
    return typeof reply === 'number' ? new Response('{}', { status: reply }) : Response.json(reply);
  }));
}

const shown = async () => {
  render(<TrackRecordView />);
  await screen.findByRole('group', { name: '20-day performance' });
};
const open = () => {
  const row = screen.getByText('Every signal and what happened').closest('details') as HTMLDetailsElement;
  row.open = true;
  fireEvent(row, new Event('toggle'));
};
const listAsked = () => asked.filter((url) => url.startsWith('/api/track-record/signals'));

describe('Every signal and what happened', () => {
  it('prints a return that rounds to nothing as 0.0%, in no colour', async () => {
    const [day, week, ...later] = signal('a', 'NVDA').periods;
    serve({ [FIRST]: page([signal('a', 'NVDA', { periods: [{ ...day, returnPct: -0.04 }, week, ...later] })], 1) });
    await shown();
    open();
    const flat = await screen.findByText('1 day 0.0%');
    expect(flat.className).not.toBe(screen.getByText('5 days -1.2%').className);
    expect(document.body.textContent).not.toContain('-0.0');
  });

  it('reads the list only once its row is opened', async () => {
    serve({ [FIRST]: page([signal('a', 'NVDA')], 40) });
    await shown();
    expect(listAsked()).toEqual([]);
    open();
    expect(await screen.findByText('NVDA')).toBeTruthy();
    expect(listAsked()).toEqual([FIRST]);
  });

  it('shows a signal with its band, score, time and what each holding period returned', async () => {
    serve({ [FIRST]: page([signal('a', 'NVDA')], 40) });
    await shown();
    open();
    const row = within((await screen.findByText('NVDA')).closest('li') as HTMLElement);
    expect(row.getByText('NVIDIA')).toBeTruthy();
    expect(row.getByText('Strong setup · score 78 · Wed 10 Jun 15:00 New York')).toBeTruthy();
    for (const figure of ['1 day +0.4%', '5 days -1.2%', '20 days not yet', '60 days not yet']) expect(row.getByText(figure)).toBeTruthy();
  });

  it('opens the stock a row names', async () => {
    serve({ [FIRST]: page([signal('a', 'NVDA'), signal('b', 'BHP.AX')], 40) });
    await shown();
    open();
    await screen.findByText('NVDA');
    const links = within(screen.getByRole('list', { name: 'Every signal' })).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/tickers/NVDA', '/tickers/BHP.AX']);
  });

  it('writes the year for a signal from another year, and leaves out a score it does not have', async () => {
    serve({ [FIRST]: page([signal('old', 'AMD', { time: '2024-03-05T15:00:00Z', timeLocal: 'Tue 5 Mar 10:00 New York', band: 'watchlist_setup', score: null })], 40) });
    await shown();
    open();
    expect(await screen.findByText('Watchlist setup · Tue 5 Mar 10:00 New York, 2024')).toBeTruthy();
  });

  it('says the list is shorter than the count of every signal recorded', async () => {
    serve({ [FIRST]: page([signal('a', 'NVDA')], 40) });
    await shown();
    open();
    expect(await screen.findByText('40 signals, newest first.')).toBeTruthy();
    expect(screen.getByText('This list keeps the first signal of each trading day for a name in a band, so it is shorter than the 55 recorded.')).toBeTruthy();
  });

  it('does not say shorter when the list holds every signal recorded', async () => {
    serve({ [FIRST]: page([signal('a', 'NVDA')], 55) });
    await shown();
    open();
    expect(await screen.findByText('55 signals, newest first.')).toBeTruthy();
    expect(screen.queryByText(/shorter than/)).toBeNull();
  });

  it('carries on a page at a time, and stops offering more at the end', async () => {
    serve({ [FIRST]: page([signal('a', 'NVDA')], 40, 'next-1'), [SECOND]: page([signal('b', 'AMD')], 40) });
    await shown();
    open();
    await screen.findByText('NVDA');
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('AMD')).toBeTruthy();
    expect(screen.getByText('NVDA')).toBeTruthy();
    expect(listAsked()).toEqual([FIRST, SECOND]);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('says so when the list cannot be read, and shows no rows', async () => {
    serve({ [FIRST]: 500 });
    await shown();
    open();
    expect(await screen.findByText('Could not load the list.')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Every signal' })).toBeNull();
  });

  it('says no signals are listed when the list is empty', async () => {
    serve({ [FIRST]: page([], 0) });
    await shown();
    open();
    expect(await screen.findByText('No signals are listed yet.')).toBeTruthy();
  });

  it('is not offered on a sample record', async () => {
    serve({}, { demo: true });
    render(<TrackRecordView />);
    await screen.findByText('By score band');
    expect(screen.queryByText('Every signal and what happened')).toBeNull();
  });
});
