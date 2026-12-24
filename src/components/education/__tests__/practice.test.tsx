// @vitest-environment jsdom
/**
 * Practice (learn-practice.html): past setups read from Lyra's own scan history as stored, never made
 * up; the pattern's right answer is the engine's own reading; What would you do? is never graded and
 * shows what happened only after a choice; Reflect appears once a trade is logged and keeps its answers
 * on this device, which "Clear this device" removes and the local copy carries.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { PracticeView } from '@/components/education/PracticeView';
import { CLEAR_LOCAL_REMOVES, buildLocalCopy } from '@/lib/account';
import { loadPastSetups, pickSetups, toPastSetup, type OutcomeRead, type PastSetup, type PracticeDb } from '@/lib/practice';
import { TRADE_REFLECTIONS_KEY, loadReflections } from '@/lib/trade-reflections';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(() => {
  installMemoryStorage();
  window.history.replaceState(null, '', '/education/practice');
});
afterEach(cleanup);

const row = (symbol: string, time: string, over: Partial<OutcomeRead> = {}): OutcomeRead => ({
  symbol,
  signal_candle_time: time,
  signal_score: 81,
  return_1d: 0.4,
  return_5d: -1.2,
  return_20d: 6.2,
  ...over,
});
const hours = (n: number, end = '2026-07-14T15:00:00Z') =>
  Array.from({ length: n }, (_, i) => ({ candle_time: new Date(Date.parse(end) - (n - 1 - i) * 3_600_000).toISOString(), close: 100 - i + (i > n - 4 ? 3 * (i - n + 4) : 0) }));

const setup = (symbol: string, over: Partial<PastSetup> = {}): PastSetup => ({
  ...toPastSetup(row(symbol, '2026-07-14T15:00:00.000Z'), hours(40), `${symbol} Corp`)!,
  ...over,
});

describe('reading past setups', () => {
  it('takes the newest outcome per name, and only ones with a measured 20-day result', () => {
    const picked = pickSetups(
      [row('AAA', '2026-07-01T10:00:00Z'), row('BBB', '2026-07-03T10:00:00Z'), row('AAA', '2026-07-05T10:00:00Z'), row('CCC', '2026-07-06T10:00:00Z', { return_20d: null })],
      5,
    );
    expect(picked.map((p) => [p.symbol, p.signal_candle_time])).toEqual([['AAA', '2026-07-05T10:00:00Z'], ['BBB', '2026-07-03T10:00:00Z']]);
  });

  it('draws only the stored closes up to the signal, oldest first, and nothing from too few', () => {
    const after = { candle_time: '2026-07-14T16:00:00.000Z', close: 999 };
    const past = toPastSetup(row('AAA', '2026-07-14T15:00:00.000Z', { signal_score: '78.6' }), [...hours(80).reverse(), after], 'Acme')!;
    expect(past.closes).toHaveLength(60);
    expect(past.closes).not.toContain(999);
    expect(past.to).toBe('2026-07-14T15:00:00.000Z');
    expect(past.score).toBe(79);
    expect(toPastSetup(row('AAA', '2026-07-14T15:00:00.000Z'), hours(5), null)).toBeNull();
  });

  /** A query builder that answers each table from `answers`, recording every filter it was given. */
  function fakeDb(answers: Record<string, { data: unknown; error?: unknown }>, calls: string[] = []): PracticeDb {
    return {
      from(table: string) {
        return {
          select() {
            const query = {
              eq: (c: string, v: unknown) => (calls.push(`${table}.${c}=${String(v)}`), query),
              in: () => query,
              lte: () => query,
              not: (c: string) => (calls.push(`${table}.${c} not null`), query),
              order: () => query,
              limit: () => query,
              then: (resolve: (value: { data: unknown; error: unknown }) => unknown) => Promise.resolve({ data: answers[table]?.data ?? null, error: answers[table]?.error ?? null }).then(resolve),
            };
            return query as never;
          },
        };
      },
    };
  }

  it('reads strong setups with a 20-day result and the hourly closes before each', async () => {
    const calls: string[] = [];
    const read = await loadPastSetups(
      fakeDb({ signal_outcomes: { data: [row('AAA', '2026-07-14T15:00:00.000Z')] }, stock_tickers: { data: [{ symbol: 'AAA', company_name: 'Acme' }] }, stock_candles: { data: hours(30) } }, calls),
    );
    expect(read.state).toBe('ready');
    expect(read.state === 'ready' && read.setups[0]).toMatchObject({ symbol: 'AAA', company: 'Acme', score: 81 });
    expect(calls).toEqual(expect.arrayContaining(['signal_outcomes.signal_status=strong_setup', 'signal_outcomes.return_20d not null', 'stock_candles.timeframe=1h']));
  });

  it('says why there is nothing: no history here, none drawable, or a failed read', async () => {
    expect(await loadPastSetups(null)).toEqual({ state: 'no-history' });
    expect(await loadPastSetups(fakeDb({ signal_outcomes: { data: [] } }))).toEqual({ state: 'none' });
    expect(await loadPastSetups(fakeDb({ signal_outcomes: { data: [row('AAA', '2026-07-14T15:00:00.000Z')] }, stock_candles: { data: hours(3) } }))).toEqual({ state: 'none' });
    expect(await loadPastSetups(fakeDb({ signal_outcomes: { data: null, error: { message: 'down' } } }))).toEqual({ state: 'unread' });
  });
});

describe('the Practice page', () => {
  const ready = { state: 'ready' as const, setups: [setup('AAA'), setup('BBB', { returns: { d1: null, d5: 2.5, d20: -3.1 } })] };

  it('says in words when this device has no scan history, and still offers the Paper Bot', () => {
    render(<PracticeView read={{ state: 'no-history' }} solo />);
    expect(screen.getByText("Past setups come from Lyra's scan history.")).toBeTruthy();
    expect(screen.getByRole('link', { name: /Try it with pretend money/ }).getAttribute('href')).toBe('/paper-bot');
    expect(screen.queryByRole('button', { name: 'Have a go' })).toBeNull();
    expect(screen.getByText('After you log one')).toBeTruthy();
  });

  it('shows a past setup to study, then the engine\'s own reading and why: not a quiz', () => {
    render(<PracticeView read={ready} solo />);
    expect(screen.getAllByText(/Hourly closes · past data/)[0]).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Have a look' }));
    expect((window.history.state as { practiceView?: string }).practiceView).toBe('pattern');
    expect(screen.getByRole('heading', { level: 1, name: 'Study a past setup' })).toBeTruthy();
    expect(screen.queryAllByRole('radio')).toEqual([]);
    expect(screen.queryByRole('region', { name: "Lyra's reading" })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: "Show Lyra's reading" }));
    const reading = screen.getByRole('region', { name: "Lyra's reading" });
    expect(within(reading).getByText('Strong setup')).toBeTruthy();
    expect(within(reading).getByText('Score 81')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/not\s+a\s+promise/);
  });

  it('shows cases in date order, oldest first, whatever happened next', () => {
    const older = setup('OLD', { signalTime: '2026-06-01T15:00:00.000Z', returns: { d1: -2, d5: -4, d20: -9.5 } });
    const newer = setup('NEW', { signalTime: '2026-07-01T15:00:00.000Z', returns: { d1: 1, d5: 3, d20: 12 } });
    render(<PracticeView read={{ state: 'ready', setups: [newer, older] }} solo />);
    fireEvent.click(screen.getByRole('button', { name: 'Have a look' }));
    expect(screen.getByText('OLD · OLD Corp')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next setup' }));
    expect(screen.getByText('NEW · NEW Corp')).toBeTruthy();
  });

  it('never grades What would you do?, and shows what happened only after a choice', () => {
    render(<PracticeView read={ready} solo />);
    fireEvent.click(screen.getByRole('button', { name: /What would you do\?/ }));
    expect(screen.queryByRole('region', { name: 'What happened' })).toBeNull();
    expect(screen.getByText(/One past case · signal on/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip it' }));
    const happened = screen.getByRole('region', { name: 'What happened' });
    expect(within(happened).getByText('+6.2%')).toBeTruthy();
    expect(within(happened).getByText('20 days after the signal')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/one\s+past\s+case,\s+not\s+a\s+forecast/);
    expect(screen.queryByText('Yes')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next setup' }));
    fireEvent.click(screen.getByRole('button', { name: 'Wait and watch' }));
    expect(within(screen.getByRole('region', { name: 'What happened' })).getByText('Not measured')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See the Track Record' }).getAttribute('href')).toBe('/track-record');
  });

  it('offers Reflect once a trade is logged, and keeps the answers on this device', async () => {
    window.localStorage.setItem(
      'lyra.trades.logs',
      JSON.stringify([{ id: 'local-1', symbol: 'MDB', side: 'buy', notional_value: 300, quantity_delta: 1, fill_price: 300, cash_delta: -300, status: 'applied', source: 'chat', created_at: '2026-12-17T01:00:00Z', undone_at: null, currency: 'USD' }]),
    );
    render(<PracticeView read={ready} solo />);
    fireEvent.click(await screen.findByRole('button', { name: /Reflect on a trade/ }));
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'No plan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rushed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(loadReflections()['local-1']).toMatchObject({ plan: 'none', feeling: 'rushed' });
    expect(screen.getByText('Saved on this device.')).toBeTruthy();
    expect(screen.getByText('Only you see this; it is kept on this device only.')).toBeTruthy();
  });

  it('draws the three practice rows with a tile each, and ends on its one-sentence foot lines', async () => {
    window.localStorage.setItem(
      'lyra.trades.logs',
      JSON.stringify([{ id: 'local-1', symbol: 'MDB', side: 'buy', notional_value: 300, quantity_delta: 1, fill_price: 300, cash_delta: -300, status: 'applied', source: 'chat', created_at: '2026-12-17T01:00:00Z', undone_at: null, currency: 'USD' }]),
    );
    render(<PracticeView read={ready} solo />);
    await screen.findByRole('button', { name: /Reflect on a trade/ });
    const rows = within(screen.getByRole('region', { name: 'More practice' })).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent?.replace(/Your MDB trade.*/, 'Your MDB trade'))).toEqual([
      'What would you do?A past setup, then what happened',
      'Try it with pretend moneyOpens the Paper Bot',
      'Reflect on a tradeYour MDB trade',
    ]);
    // A compass, a flask and a book, as drawn; each row with its arrow.
    expect(rows.map((row) => row.querySelector('svg')?.getAttribute('class')?.match(/lucide-[a-z-]+/)?.[0])).toEqual(['lucide-compass', 'lucide-flask-conical', 'lucide-book']);
    for (const row of rows) expect(row.querySelector('svg.lucide-chevron-right')).toBeTruthy();
    expect(screen.getByText(/Past data only; practice is not advice\./)).toBeTruthy();
  });

  // An account whose trade log could not be read may well have logged trades: "After you log one" would be untrue.
  it('says the trades could not be read when the read fails, and not that none are logged', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    try {
      render(<PracticeView read={ready} solo={false} />);
      expect(await screen.findByText('Your trades could not be read just now')).toBeTruthy();
      expect(screen.queryByText('After you log one')).toBeNull();
      expect(screen.queryByRole('button', { name: /Reflect on a trade/ })).toBeNull();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('says nothing about logged trades while they are still being read', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}));
    try {
      render(<PracticeView read={ready} solo={false} />);
      const reflect = within(screen.getByRole('region', { name: 'More practice' })).getAllByRole('listitem')[2]!;
      expect(reflect.textContent).toBe('Reflect on a trade');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('"Clear this device" names the reflections, and the local copy carries them', () => {
    window.localStorage.setItem(TRADE_REFLECTIONS_KEY, JSON.stringify({ v: 1, byTrade: { t1: { plan: 'followed', feeling: 'calm', at: '2026-12-18T00:00:00Z' } } }));
    expect(CLEAR_LOCAL_REMOVES).toContain('Your reflections on your trades');
    expect(buildLocalCopy(window.localStorage, new Date('2026-12-18T00:00:00Z')).data[TRADE_REFLECTIONS_KEY]).toBeTruthy();
  });
});
