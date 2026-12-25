// @vitest-environment jsdom
/**
 * Practice (learn-practice-v3.html): past charts read from Lyra's own scan history as stored, never made
 * up; the pattern's right answer is one the chart itself shows, and nothing is asked when every chart would
 * have the same one; What would you do? is never graded and shows what happened only after a choice;
 * Reflect asks about a logged trade and keeps its answers on this device, which "Clear this device"
 * removes and the local copy carries.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { PracticePending, PracticeView } from '@/components/education/PracticeView';
import { CLEAR_LOCAL_REMOVES, buildLocalCopy } from '@/lib/account';
import { loadPastSetups, pickCharts, pickSetups, shapeOf, toPastSetup, type OutcomeRead, type PastSetup, type PatternChart, type PracticeDb } from '@/lib/practice';
import { TRADE_REFLECTIONS_KEY, loadReflections } from '@/lib/trade-reflections';
import { bareDollars } from '../../../../tests/setup/bare-dollars';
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

/** One close an hour, ending at the signal. */
const SIGNAL = '2026-07-14T15:00:00.000Z';
const closing = (closes: number[], end = SIGNAL) => closes.map((close, i) => ({ candle_time: new Date(Date.parse(end) - (closes.length - 1 - i) * 3_600_000).toISOString(), close }));
const line = (count: number, from: number, step: number) => Array.from({ length: count }, (_, i) => from + step * i);
/** 180 closes: up to a new high, down to a new low, then a small turn up that is still under where it began. */
const UP_DOWN_TURN = [...line(70, 100, 1), ...line(100, 168, -1), ...line(10, 70, 1)];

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

  it('takes nothing from too few stored closes, and keeps the measured returns as they are', () => {
    expect(toPastSetup(row('AAA', SIGNAL, { signal_score: '78.6' }), hours(80), 'Acme')).toMatchObject({ score: 79, company: 'Acme', returns: { d1: 0.4, d5: -1.2, d20: 6.2 } });
    expect(toPastSetup(row('AAA', SIGNAL), hours(5), null)).toBeNull();
  });

  it('keeps the closes up to the signal for the choice, and none from after it', () => {
    const later = closing([500, 600], '2026-07-14T17:00:00.000Z');
    const { before } = toPastSetup(row('AAA', SIGNAL), [...later, ...closing(line(80, 100, 1))], null)!;
    expect(before.closes).toEqual(line(60, 120, 1));
    expect(before.to).toBe(SIGNAL);
    expect(before.from).toBe('2026-07-12T04:00:00.000Z');
  });

  it('draws the move after a signal only to a stored close that agrees with the measured result', () => {
    const before = closing(line(30, 100, 0));
    // One close an hour after the signal, up a tenth of a percent each: the 140th is up 14%.
    const after = Array.from({ length: 160 }, (_, i) => ({ candle_time: new Date(Date.parse(SIGNAL) + (i + 1) * 3_600_000).toISOString(), close: 100 + (i + 1) / 10 }));
    const agreed = toPastSetup(row('AAA', SIGNAL, { return_20d: 14 }), [...after, ...before], null)!.after!;
    expect(agreed.points).toHaveLength(141);
    expect(agreed.points[0]).toBe(0);
    expect(agreed.points[140]).toBeCloseTo(14, 5);
    expect(agreed.to).toBe(after[139]!.candle_time);
    // No stored close is down 9%, and three weeks have not been stored: no line rather than a line that disagrees.
    // An exchange with a shorter day: the measured close is the 120th, and the 138th only comes near it.
    const shorter = after.map((bar, at) => ({ ...bar, close: at === 119 ? 107 : at === 137 ? 107.04 : 90 }));
    expect(toPastSetup(row('AAA', SIGNAL, { return_20d: 7 }), [...before, ...shorter], null)!.after!.to).toBe(after[119]!.candle_time);
    // Two closes that agree equally: the one nearer the usual place, the 140th.
    const twice = after.map((bar, at) => ({ ...bar, close: at === 104 || at === 137 ? 107 : 90 }));
    expect(toPastSetup(row('AAA', SIGNAL, { return_20d: 7 }), [...before, ...twice], null)!.after!.to).toBe(after[137]!.candle_time);
    expect(toPastSetup(row('AAA', SIGNAL, { return_20d: -9 }), [...before, ...after], null)!.after).toBeNull();
    expect(toPastSetup(row('AAA', SIGNAL, { return_20d: 5 }), [...before, ...after.slice(0, 60)], null)!.after).toBeNull();
  });

  it('reads a chart as breaking out or falling only when it ends at its highest or lowest close', () => {
    expect(shapeOf(line(20, 50, 1))).toBe('breaking');
    expect(shapeOf(line(20, 50, -1))).toBe('falling');
    expect(shapeOf([...line(20, 50, -1), 33])).toBeNull();
    // Level with an earlier high is not a new high.
    expect(shapeOf([...line(20, 50, 1), 69])).toBeNull();
    expect(shapeOf(line(5, 50, 1))).toBeNull();
  });

  it('gives every chart an answer its own closes show, one chart a name, and more than one answer in all', () => {
    const charts = pickCharts(['CCC', 'AAA', 'BBB'].map((symbol) => ({ row: row(symbol, SIGNAL), candles: closing(UP_DOWN_TURN), company: null })));
    expect(charts.map((chart) => [chart.symbol, chart.pattern])).toEqual([['AAA', 'turning'], ['BBB', 'falling'], ['CCC', 'breaking']]);
    for (const { closes, pattern } of charts) {
      expect(closes).toHaveLength(60);
      const last = closes[closes.length - 1]!;
      if (pattern === 'breaking') expect(last).toBe(Math.max(...closes));
      if (pattern === 'falling') expect(last).toBe(Math.min(...closes));
      if (pattern === 'turning') expect(last > Math.min(...closes) && last < closes[0]!).toBe(true);
    }
  });

  it('never shows a close from after the signal, and asks nothing when every chart has the same answer', () => {
    const later = { candle_time: '2026-07-14T16:00:00.000Z', close: 9999 };
    const names = ['AAA', 'BBB'].map((symbol) => ({ row: row(symbol, SIGNAL), candles: [...closing(UP_DOWN_TURN), later], company: null }));
    expect(pickCharts(names).flatMap((chart) => chart.closes)).not.toContain(9999);
    const rising = ['AAA', 'BBB'].map((symbol) => ({ row: row(symbol, SIGNAL), candles: closing(line(180, 10, 1)), company: null }));
    expect(pickCharts(rising)).toEqual([]);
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
              gt: () => query,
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

  it('names the feed each stored close came from, and none where a row does not say', async () => {
    const read = async (source: (at: number) => string | null) => {
      const candles = hours(40).map((candle, at) => ({ ...candle, source: source(at) }));
      const result = await loadPastSetups(fakeDb({ signal_outcomes: { data: [row('AAA', SIGNAL)] }, stock_candles: { data: candles } }));
      return result.state === 'ready' ? result.setups[0]!.feed : result.state;
    };
    expect(await read(() => 'yfinance')).toBe('Yahoo Finance');
    expect(await read((at) => (at < 20 ? 'yfinance' : 'stooq'))).toBe('Yahoo Finance and Stooq');
    expect(await read((at) => (at < 39 ? 'yfinance' : null))).toBeUndefined();
    expect(await read(() => 'something-new')).toBeUndefined();
  });

  it('says why there is nothing: no history here, none drawable, or a failed read', async () => {
    expect(await loadPastSetups(null)).toEqual({ state: 'no-history' });
    expect(await loadPastSetups(fakeDb({ signal_outcomes: { data: [] } }))).toEqual({ state: 'none' });
    expect(await loadPastSetups(fakeDb({ signal_outcomes: { data: [row('AAA', '2026-07-14T15:00:00.000Z')] }, stock_candles: { data: hours(3) } }))).toEqual({ state: 'none' });
    expect(await loadPastSetups(fakeDb({ signal_outcomes: { data: null, error: { message: 'down' } } }))).toEqual({ state: 'unread' });
  });
});

describe('the Practice page', () => {
  const drawn = (symbol: string, pattern: PatternChart['pattern'], closes: number[]): PatternChart => ({ symbol, company: `${symbol} Corp`, closes, from: '2026-07-01T15:00:00.000Z', to: SIGNAL, pattern });
  const charts = [drawn('AAA', 'turning', [...line(50, 200, -1), ...line(10, 152, 1)]), drawn('BBB', 'breaking', line(60, 100, 1))];
  const ready = { state: 'ready' as const, charts, setups: [setup('AAA'), setup('BBB', { returns: { d1: null, d5: 2.5, d20: -3.1 } })] };

  it('says in words when this device has no scan history, and still offers the Paper Bot', () => {
    render(<PracticeView read={{ state: 'no-history' }} solo />);
    expect(screen.getByText("Past charts come from Lyra's scan history.")).toBeTruthy();
    expect(screen.getByRole('link', { name: /Try it with pretend money/ }).getAttribute('href')).toBe('/paper-bot');
    expect(screen.queryAllByRole('radio')).toEqual([]);
    expect(screen.getByText('After you log one')).toBeTruthy();
  });

  it('opens on a chart to read, and answers in place with why', () => {
    render(<PracticeView read={ready} solo />);
    expect(screen.getByRole('heading', { level: 1, name: 'Practice' })).toBeTruthy();
    const card = screen.getByRole('region', { name: 'Spot the pattern' });
    // The picture is said in prices, and never says which answer is right.
    const picture = within(card).getByRole('img').getAttribute('aria-label')!;
    expect(picture).toBe('AAA hourly closes, past data, 1 July to 14 July 2026: starts at US$200, lowest US$151, highest US$200, ends at US$161.');
    expect(screen.queryByText('Yes')).toBeNull();

    const wrong = screen.getByRole('radio', { name: 'Still falling' });
    wrong.focus();
    fireEvent.click(wrong);
    expect(within(card).getByText('It is off its low, and still under where it began.')).toBeTruthy();
    expect(within(card).getByText('Yes')).toBeTruthy();
    // The same card, still there with the focus in it: only the page's name and what is under it changed.
    expect(screen.getByRole('region', { name: 'Spot the pattern' })).toBe(card);
    expect(document.activeElement).toBe(wrong);
    expect(screen.getByRole('heading', { level: 1, name: 'Spot the pattern' })).toBeTruthy();
    expect((window.history.state as { practiceView?: string }).practiceView).toBe('pattern');

    fireEvent.click(screen.getByRole('radio', { name: 'Fallen and starting to turn' }));
    expect(within(card).getByText('This is the setup Lyra scores.')).toBeTruthy();
  });

  it('goes to the next chart unanswered, and back to Practice with nothing left picked', () => {
    render(<PracticeView read={ready} solo />);
    fireEvent.click(screen.getByRole('radio', { name: 'Still falling' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next chart' }));
    expect(screen.getByText('BBB')).toBeTruthy();
    expect(screen.getAllByRole('radio').some((radio) => (radio as HTMLInputElement).checked)).toBe(false);
    expect(screen.queryByRole('button', { name: 'Next chart' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Breaking out to new highs' }));
    expect(screen.getByText('It ends at its highest close.')).toBeTruthy();
    fireEvent.popState(window, { state: null });
    expect(screen.getByRole('heading', { level: 1, name: 'Practice' })).toBeTruthy();
    expect(screen.getAllByRole('radio').some((radio) => (radio as HTMLInputElement).checked)).toBe(false);
  });

  it('prints the chart scale as different prices, in cents for a cheap share', () => {
    const cheap = drawn('LOW', 'breaking', line(60, 4, 0.005));
    const { container } = render(<PracticeView read={{ state: 'ready', charts: [cheap, charts[0]!], setups: ready.setups }} solo />);
    const scale = [...container.querySelectorAll('[aria-label="Spot the pattern"] span')].map((el) => el.textContent ?? '').filter((text) => /^\d+\.\d\d$/.test(text));
    expect(scale.length).toBeGreaterThan(1);
    expect(new Set(scale).size).toBe(scale.length);
    expect(scale).toContain('4.00');
    // The line under the chart says whose dollars those are, and no price on the card is a bare "$".
    expect(screen.getByText(/^Hourly closes in US\$: /)).toBeTruthy();
    expect(bareDollars(container)).toEqual([]);
  });

  it('asks nothing when the charts give no fair question, and still offers a past setup', () => {
    render(<PracticeView read={{ ...ready, charts: [] }} solo />);
    expect(screen.getByText('No pattern to spot yet.')).toBeTruthy();
    expect(screen.queryAllByRole('radio')).toEqual([]);
    expect(screen.getByRole('button', { name: /What would you do\?/ })).toBeTruthy();
  });

  it('says a failed read failed, when it was tried, and offers to try again', () => {
    render(<PracticeView read={{ state: 'unread' }} solo triedAt="2026-12-24T10:41:00.000Z" />);
    const said = screen.getByRole('alert');
    expect(said.textContent).toMatch(/Past charts could not be read just now/);
    expect(said.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-24T10:41:00.000Z');
    expect(screen.getByRole('button', { name: 'Try again' }).closest('form')?.getAttribute('action')).toBe('/education/practice');
    expect(screen.getByRole('link', { name: /Try it with pretend money/ })).toBeTruthy();
    expect(screen.queryByText('After you log one')).toBeNull();
  });

  it('keeps the page head while the past charts are read, and says what is loading', () => {
    render(<PracticePending />);
    expect(screen.getByRole('heading', { level: 1, name: 'Practice' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Loading past charts');
  });

  it('shows cases in date order, oldest first, whatever happened next', () => {
    const older = setup('OLD', { signalTime: '2026-06-01T15:00:00.000Z', returns: { d1: -2, d5: -4, d20: -9.5 } });
    const newer = setup('NEW', { signalTime: '2026-07-01T15:00:00.000Z', returns: { d1: 1, d5: 3, d20: 12 } });
    render(<PracticeView read={{ state: 'ready', charts, setups: [newer, older] }} solo />);
    fireEvent.click(screen.getByRole('button', { name: /What would you do\?/ }));
    expect(screen.getByText(/OLD scored 81 on 1 June\./)).toBeTruthy();
    expect(screen.getByText('A past setup · June 2026')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip it' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next setup' }));
    expect(screen.getByText(/NEW scored 81/)).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'What happened' })).toBeNull();
  });

  it('shows the name and its chart up to the day of the choice, before any choice is made', () => {
    const before = { closes: line(60, 200, -1), from: '2026-07-02T15:00:00.000Z', to: SIGNAL };
    render(<PracticeView read={{ ...ready, setups: [setup('AAA', { before, after: { points: [0, 8, 6.2], to: '2026-08-11T15:00:00.000Z' } })] }} solo />);
    fireEvent.click(screen.getByRole('button', { name: /What would you do\?/ }));
    const asked = screen.getByRole('region', { name: 'The setup' });
    expect(within(asked).getByText('AAA Corp · past data, hourly')).toBeTruthy();
    const chart = within(asked).getByRole('img', { name: /^AAA hourly closes, past data, 2 July to 14 July 2026: starts at US\$200, lowest US\$141, highest US\$200/ });
    // The question comes after the picture, and nothing from after that day is on the page.
    expect(chart.compareDocumentPosition(within(asked).getByRole('button', { name: 'Skip it' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Aug/);
    fireEvent.click(within(asked).getByRole('button', { name: 'Skip it' }));
    expect(within(screen.getByRole('region', { name: 'What happened' })).getByRole('img', { name: /to 11 Aug 2026/ })).toBeTruthy();
    // The first picture stays where it was, so the two read one after the other.
    expect(within(asked).getByRole('img', { name: /to 14 July 2026/ })).toBeTruthy();
  });

  it('never grades What would you do?, and shows what happened only after a choice', () => {
    const after = { points: [0, -4.1, 8, 6.2], to: '2026-08-11T15:00:00.000Z' };
    render(<PracticeView read={{ ...ready, setups: [setup('AAA', { after }), ready.setups[1]!] }} solo />);
    fireEvent.click(screen.getByRole('button', { name: /What would you do\?/ }));
    expect(screen.queryByRole('region', { name: 'What happened' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Skip it' }));
    const happened = screen.getByRole('region', { name: 'What happened' });
    expect(within(happened).getByRole('img', { name: 'AAA from 14 July to 11 Aug 2026: ended +6.2%, lowest -4.1%, highest +8.0%.' })).toBeTruthy();
    // Each figure sits under its own words, so the one-day move is never read as the 20-day one.
    const tiles = [...happened.querySelectorAll('dl > div')].map((tile) => tile.textContent);
    expect(tiles).toEqual(['20 days later+6.2%', '1 day later+0.4%']);
    expect(within(happened).getByText('There is no right answer here.')).toBeTruthy();
    expect(screen.queryByText('Yes')).toBeNull();
    expect(screen.getByRole('link', { name: 'See the Track Record' }).getAttribute('href')).toBe('/track-record');

    // The next has no one-day move measured and no line that agrees: the five-day one is shown as itself, with no picture.
    fireEvent.click(screen.getByRole('button', { name: 'Next setup' }));
    fireEvent.click(screen.getByRole('button', { name: 'Wait and watch' }));
    const second = screen.getByRole('region', { name: 'What happened' });
    expect(within(second).queryByRole('img')).toBeNull();
    expect([...second.querySelectorAll('dl > div')].map((tile) => tile.textContent)).toEqual(['20 days later-3.1%', '5 days later+2.5%']);
  });

  it('names the feed under each past chart and under what happened, with a day even when no line can be drawn', () => {
    const feed = 'Yahoo Finance';
    render(<PracticeView read={{ ...ready, charts: charts.map((chart) => ({ ...chart, feed })), setups: [setup('AAA', { after: null, feed })] }} solo />);
    expect(within(screen.getByRole('region', { name: 'Spot the pattern' })).getByText('Hourly closes in US$: Yahoo Finance')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /What would you do\?/ }));
    expect(within(screen.getByRole('region', { name: 'The setup' })).getByText('Hourly closes in US$: Yahoo Finance')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip it' }));
    const happened = screen.getByRole('region', { name: 'What happened' });
    expect(within(happened).queryByRole('img')).toBeNull();
    expect(within(happened).getByText('Counted in trading days from 14 July 2026, on Yahoo Finance prices')).toBeTruthy();
  });

  it('names no feed when the stored closes do not say', () => {
    render(<PracticeView read={ready} solo />);
    expect(screen.getByText('Hourly closes in US$: the feed was not kept')).toBeTruthy();
    expect(document.body.textContent).not.toContain('Yahoo');
  });

  it('with nothing logged, Reflect says so and leads to logging a trade', async () => {
    render(<PracticeView read={ready} solo />);
    fireEvent.click(await screen.findByRole('button', { name: /Reflect on a trade/ }));
    expect(screen.getByText('No trade logged yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Log a trade' }).getAttribute('href')).toBe('/trades');
    fireEvent.click(screen.getByRole('button', { name: /What would you do\?/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'What would you do?' })).toBeTruthy();
  });

  it('offers Reflect once a trade is logged, and keeps the answers on this device', async () => {
    window.localStorage.setItem(
      'lyra.trades.logs',
      JSON.stringify([{ id: 'local-1', symbol: 'MDB', side: 'buy', notional_value: 300, quantity_delta: 1, fill_price: 300, cash_delta: -300, status: 'applied', source: 'chat', created_at: '2026-12-17T01:00:00Z', undone_at: null, currency: 'USD' }]),
    );
    render(<PracticeView read={ready} solo />);
    fireEvent.click(await screen.findByRole('button', { name: /Reflect on a trade/ }));
    const trade = screen.getByRole('region', { name: 'Your trade' });
    expect(within(trade).getByText('You logged a buy')).toBeTruthy();
    expect(within(trade).getByText('US$300.00')).toBeTruthy();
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
