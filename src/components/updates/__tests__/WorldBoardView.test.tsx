// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { buildWorldSnapshot, type DailyBars } from '@/lib/world/compute';
import { WORLD_INSTRUMENTS } from '@/lib/world/instruments';
import { sessionLabel } from '@/lib/world/text';
import { MOOD_WAIT_MS, moodFrom, WorldBoardLoader, WorldBoardView } from '../WorldBoardView';
import { demoMarketContext } from '@/lib/market-context';
import { DAY_BEFORE, FIVE, FOUR, THREE } from '@/app/visual-library/market-mood/states';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// Absolute instants only - the repo rule.
const NOW = Date.parse('2026-11-17T22:00:00Z');
function bars(closes: number[], timezone: string): DailyBars {
  const start = Date.parse('2026-07-01T01:00:00Z') / 1000;
  return { closes, times: closes.map((_, i) => start + i * 86_400), timezone, period: null };
}
const series = (tail: number[]) => [...Array.from({ length: 70 - tail.length }, () => 100), ...tail];

/** One bar per weekday, the last on `lastDay`, stamped at `hourUtc` (so each falls on that day in the exchange's zone). */
function weekdayBars(tail: number[], lastDay: string, timezone: string, hourUtc: number, extra?: { close: number; at: string }): DailyBars {
  const closes = series(tail);
  const times: number[] = [];
  let t = Date.parse(`${lastDay}T${String(hourUtc).padStart(2, '0')}:00:00Z`);
  while (times.length < closes.length) {
    const weekday = new Date(t).getUTCDay();
    if (weekday !== 0 && weekday !== 6) times.unshift(t / 1000);
    t -= 86_400_000;
  }
  return extra
    ? { closes: [...closes, extra.close], times: [...times, Date.parse(extra.at) / 1000], timezone, period: null }
    : { closes, times, timezone, period: null };
}

/** The card a region heading sits in. */
const card = (label: string) => screen.getByText(label).closest('details') as HTMLDetailsElement;

describe('WorldBoardView', () => {
  it('opens a region in place without losing the other market closes', () => {
    const snapshot = buildWorldSnapshot(new Map([
      ['^N225', bars(series([100, 97]), 'Asia/Tokyo')],
      ['^GDAXI', bars(series([100, 101]), 'Europe/Berlin')],
    ]), NOW);
    render(<WorldBoardView snapshot={snapshot} />);
    fireEvent.click(screen.getByText('World markets'));
    expect(card('Asia').open).toBe(false);
    fireEvent.click(screen.getByText('Asia'));
    expect(card('Asia').open).toBe(true);
    expect(card('Asia').querySelector('ul')?.textContent).toContain('Nikkei 225');
    expect(card('Europe').open).toBe(false);
  });

  it('lets a long market name wrap, never cuts it', () => {
    // The six the live walk found cut off at 375 wide (row 212).
    const long = ['005930.KS', '^STOXX', 'ASM.AS', 'BESI.AS', 'STMPA.PA', '^SOX'];
    const instruments = WORLD_INSTRUMENTS.filter((instrument) => long.includes(instrument.symbol));
    expect(instruments).toHaveLength(long.length);
    const snapshot = buildWorldSnapshot(new Map(long.map((symbol) => [symbol, bars(series([100, 101]), 'Europe/Paris')])), NOW);
    render(<WorldBoardView snapshot={snapshot} />);
    for (const { label } of instruments) {
      const name = screen.getByTitle((title) => title.startsWith(`${label} (`));
      expect(name.className).toContain('break-words');
      expect(name.className).not.toContain('truncate');
    }
  });

  it('prints each name\'s country as text, not only as a hover tip (row 552), and the read time names its place, never UTC (row 547)', () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Sydney' } as Intl.ResolvedDateTimeFormatOptions);
    const instruments = WORLD_INSTRUMENTS.filter((instrument) => ['005930.KS', '^SOX'].includes(instrument.symbol));
    const snapshot = buildWorldSnapshot(new Map(instruments.map((i) => [i.symbol, bars(series([100, 101]), 'Asia/Seoul')])), NOW);
    const { container } = render(<WorldBoardView snapshot={snapshot} />);
    for (const { market } of instruments) expect(container.textContent).toContain(market);
    // The read time names its place (Sydney first, from the pinned zone) and never says UTC.
    expect(container.textContent).toMatch(/Board read at .*Sydney time/);
    expect(container.textContent).not.toMatch(/UTC/);
  });

  it('counts the tech names at their last close on the closed row, and leads the gauges with the Australian dollar (revision 3)', () => {
    const snapshot = buildWorldSnapshot(new Map([
      ['^SOX', bars(series([100, 97]), 'America/New_York')],
      ['XLK', bars(series([100, 99]), 'America/New_York')],
      ['IGV', bars(series([100, 102]), 'America/New_York')],
      ['AUDUSD=X', bars([...Array.from({ length: 69 }, () => 0.65), 0.6526], 'Europe/London')],
    ]), NOW);
    render(<WorldBoardView snapshot={snapshot} />);
    expect(screen.getByText(`2 of 3 tech names down · ${sessionLabel(snapshot.moves.find((move) => move.symbol === 'XLK')!.session)} close`)).toBeTruthy();
    const gauges = card('Rates, currencies, commodities').querySelector('summary')!;
    expect(gauges.textContent).toContain('AUD/USD 0.6526');
    expect(gauges.textContent).toContain('+0.4%');
    expect(screen.queryByText('Macro')).toBeNull();
  });

  describe('says which day its tech count is from', () => {
    // 1pm on Thursday 24 December in Tokyo and Seoul; New York's last close is Wednesday's.
    const MIDDAY = Date.parse('2026-12-24T04:00:00Z');
    const asiaHours = { start: Date.parse('2026-12-24T00:00:00Z') / 1000, end: Date.parse('2026-12-24T06:30:00Z') / 1000 };
    const line = (names: Array<[symbol: string, day: string, zone: string, hourUtc: number, open?: typeof asiaHours]>, now: number) => {
      const board = new Map(names.map(([symbol, day, zone, hourUtc, open]) => [symbol, { ...weekdayBars([100, 97], day, zone, hourUtc), period: open ?? null }]));
      render(<WorldBoardView snapshot={buildWorldSnapshot(board, now)} />);
      return screen.getByText(/tech names/).textContent;
    };
    const SAMSUNG = ['005930.KS', '2026-12-24', 'Asia/Seoul', 3] as const;
    const HYNIX = ['000660.KS', '2026-12-24', 'Asia/Seoul', 3] as const;

    it('names one day when every market is on it', () => {
      const evening = Date.parse('2026-12-24T22:00:00Z');
      expect(line([[...SAMSUNG], ['XLK', '2026-12-24', 'America/New_York', 18]], evening)).toBe(`2 of 2 tech names down · ${sessionLabel('2026-12-24')} close`);
    });

    it('gives both days when the markets are on different ones', () => {
      expect(line([[...SAMSUNG], ['XLK', '2026-12-23', 'America/New_York', 18]], MIDDAY)).toBe(
        `2 of 2 tech names down · each market's last close (${sessionLabel('2026-12-23')} to ${sessionLabel('2026-12-24')})`,
      );
    });

    it('never calls a market that is still trading a close', () => {
      expect(line([[...SAMSUNG, asiaHours], ['XLK', '2026-12-23', 'America/New_York', 18]], MIDDAY)).toBe(
        `2 of 2 tech names down · each market's latest day (${sessionLabel('2026-12-23')} to ${sessionLabel('2026-12-24')}), some still trading`,
      );
      cleanup();
      expect(line([[...SAMSUNG, asiaHours], [...HYNIX, asiaHours]], MIDDAY)).toBe(`2 of 2 tech names down · ${sessionLabel('2026-12-24')}, still trading`);
    });
  });

  describe('says which days its Tech pulse ends on', () => {
    const ASIA = ['005930.KS', '000660.KS'];
    const TOKYO = ['8035.T', '6857.T'];
    const US = ['XLK', 'IGV'];
    const pulse = (asia: string, tokyo: string, us: string, now: string, open: { start: number; end: number } | null = null) => {
      const board = new Map([
        ...ASIA.map((symbol) => [symbol, { ...weekdayBars([100, 90], asia, 'Asia/Seoul', 3), period: open }] as const),
        ...TOKYO.map((symbol) => [symbol, weekdayBars([100, 90], tokyo, 'Asia/Tokyo', 3)] as const),
        ...US.map((symbol) => [symbol, weekdayBars([100, 90], us, 'America/New_York', 18)] as const),
      ]);
      render(<WorldBoardView snapshot={buildWorldSnapshot(board, Date.parse(now))} />);
      return screen.getByText(/^Tech pulse:/).closest('p')!.textContent;
    };

    it('names one day when every market is on it', () => {
      expect(pulse('2026-12-24', '2026-12-24', '2026-12-24', '2026-12-24T22:00:00Z')).toContain(
        `6 of 6 technology names and gauges are down over the five sessions to ${sessionLabel('2026-12-24')} close. Average -10.0%.`,
      );
    });

    it('counts from the day of a market shut since an earlier one, which the closed row leaves out', () => {
      const text = pulse('2026-12-23', '2026-12-24', '2026-12-24', '2026-12-24T22:00:00Z');
      expect(text).toContain(`6 of 6 technology names and gauges are down over the five sessions to each market's last close (${sessionLabel('2026-12-23')} to ${sessionLabel('2026-12-24')}).`);
      expect(screen.getByText(/tech names/).textContent).toBe(`4 of 4 tech names down · ${sessionLabel('2026-12-24')} close`);
    });

    it('says when some are still trading', () => {
      const open = { start: Date.parse('2026-12-24T00:00:00Z') / 1000, end: Date.parse('2026-12-24T06:30:00Z') / 1000 };
      const text = pulse('2026-12-24', '2026-12-24', '2026-12-23', '2026-12-24T04:00:00Z', open);
      expect(text).toContain(`over the five sessions to each market's latest day (${sessionLabel('2026-12-23')} to ${sessionLabel('2026-12-24')}), some still trading.`);
    });
  });

  it('leaves the closed row without a line when the tech names are evenly split', () => {
    const snapshot = buildWorldSnapshot(new Map([
      ['^SOX', bars(series([100, 97]), 'America/New_York')],
      ['IGV', bars(series([100, 102]), 'America/New_York')],
    ]), NOW);
    render(<WorldBoardView snapshot={snapshot} />);
    expect(screen.queryByText(/tech names/)).toBeNull();
  });

  it('renders nothing when the board could not be read', () => {
    const { container } = render(<WorldBoardView snapshot={null} />);
    expect(container.innerHTML).toBe('');
  });

  it('shows each region with its day and five-session moves, and names what was not read', () => {
    const snapshot = buildWorldSnapshot(
      new Map([
        ['^N225', bars(series([100, 97]), 'Asia/Tokyo')],
        ['^GDAXI', bars(series([100, 101]), 'Europe/Berlin')],
        ['^VIX', bars(series([20, 26]), 'America/Chicago')],
      ]),
      NOW,
    );
    render(<WorldBoardView snapshot={snapshot} />);
    expect(screen.getByText('The world right now')).toBeTruthy();
    expect(screen.getByText('Asia')).toBeTruthy();
    expect(screen.getByText('Europe')).toBeTruthy();
    const nikkeiDay = screen.getAllByText('-3.0%')[0]!;
    expect(nikkeiDay.className).toContain('text-negative');
    expect(screen.getAllByText('+1.0%')[0]!.className).toContain('text-positive');
    // Volatility rising is not "good": it stays neutral.
    expect(screen.getByText('+30.0%').className).toContain('text-ink-2');
    expect(screen.getByText(/Not read this time:/).textContent).toContain('KOSPI');
  });

  it('shows the futures under their own live session, apart from the cash close', () => {
    // 3:15am Wednesday in New York: Tuesday's cash close, futures trading Wednesday's session.
    const snapshot = buildWorldSnapshot(
      new Map([
        ['^GSPC', weekdayBars([100, 100.6], '2026-11-17', 'America/New_York', 21)],
        ['ES=F', weekdayBars([100], '2026-11-17', 'America/New_York', 21, { close: 99.6, at: '2026-11-18T08:00:00Z' })],
      ]),
      Date.parse('2026-11-18T08:15:00Z'),
    );
    render(<WorldBoardView snapshot={snapshot} />);
    const us = card('United States');
    expect(us.textContent).toContain(`${sessionLabel('2026-11-17')} close`);
    // The first list is the cash market's, under its close: the futures are not in it.
    expect(us.querySelector('ul')!.textContent).toContain('S&P 500');
    expect(us.querySelector('ul')!.textContent).not.toContain('futures');
    const futures = screen.getByText(`Futures now, ${sessionLabel('2026-11-18')}`).parentElement!;
    expect(futures.textContent).toContain('S&P 500 futures');
    expect(futures.textContent).toContain('-0.4%');
  });

  it("dates a market that did not trade on its region's day by its own session", () => {
    // Monday 23 Nov is a holiday in Tokyo: Japan's last session is Friday's while Seoul trades.
    const snapshot = buildWorldSnapshot(
      new Map([
        ['^KS11', weekdayBars([100, 101], '2026-11-23', 'Asia/Seoul', 6)],
        ['^HSI', weekdayBars([100, 101], '2026-11-23', 'Asia/Hong_Kong', 6)],
        ['^N225', weekdayBars([100, 94], '2026-11-20', 'Asia/Tokyo', 6)],
        ['^VIX', weekdayBars([20, 21], '2026-11-20', 'America/Chicago', 21)],
        ['GC=F', weekdayBars([100, 101], '2026-11-20', 'America/New_York', 21)],
        ['BTC-USD', weekdayBars([100, 102], '2026-11-23', 'UTC', 6)],
      ]),
      Date.parse('2026-11-23T08:15:00Z'),
    );
    render(<WorldBoardView snapshot={snapshot} />);
    const asia = card('Asia');
    expect(asia.textContent).toContain(`${sessionLabel('2026-11-23')} close`);
    expect(asia.querySelector('ul')!.textContent).not.toContain('Nikkei');
    expect(screen.getByText(`As of ${sessionLabel('2026-11-20')}`).parentElement!.textContent).toContain('Nikkei 225');
    // Friday's sharp fall is not Monday's news (the VIX line, on its own day, still is).
    const worth = screen.getByText('Worth knowing').parentElement!;
    expect(worth.textContent).toContain('VIX volatility');
    expect(worth.textContent).not.toContain('Nikkei');
    // A gauge on a later day than the rest carries that day beside its name.
    const bitcoin = screen.getByText('Bitcoin').closest('li')!;
    expect(bitcoin.textContent).toContain(sessionLabel('2026-11-23'));
  });

  describe('says "Trading now" only of an exchange that is open today', () => {
    // 1pm on Friday 25 December in Tokyo and Seoul. The source gives both exchanges their usual hours.
    const MIDDAY = Date.parse('2026-12-25T04:00:00Z');
    const hours = { start: Date.parse('2026-12-25T00:00:00Z') / 1000, end: Date.parse('2026-12-25T06:30:00Z') / 1000 };
    const heading = (names: Array<[symbol: string, day: string, zone: string, open?: typeof hours]>) => {
      const board = new Map(names.map(([symbol, day, zone, open = hours]) => [symbol, { ...weekdayBars([100, 100.4], day, zone, 3), period: open }]));
      render(<WorldBoardView snapshot={buildWorldSnapshot(board, MIDDAY)} />);
      return card('Asia').querySelector('summary')!.textContent!;
    };

    it('dates Korea on its Christmas holiday by Thursday, with Tokyo open', () => {
      const text = heading([['^KS11', '2026-12-24', 'Asia/Seoul'], ['005930.KS', '2026-12-24', 'Asia/Seoul'], ['000660.KS', '2026-12-24', 'Asia/Seoul'], ['^N225', '2026-12-25', 'Asia/Tokyo']]);
      expect(text).toContain('KOSPI');
      expect(text).toContain(`${sessionLabel('2026-12-24')} close`);
      expect(text).not.toContain('Trading now');
    });

    it('still says it of an index in its session', () => {
      expect(heading([['^N225', '2026-12-25', 'Asia/Tokyo']])).toContain('Trading now');
    });

    it('gives the day of an index that has closed, and says others are still trading', () => {
      const shut = { start: hours.start, end: Date.parse('2026-12-25T03:30:00Z') / 1000 };
      const text = heading([['^N225', '2026-12-25', 'Asia/Tokyo', shut], ['^HSI', '2026-12-25', 'Asia/Hong_Kong']]);
      expect(text).toContain('Nikkei 225');
      expect(text).toContain(`${sessionLabel('2026-12-25')}, some still trading`);
      expect(text).not.toMatch(/Trading now|close/);
    });
  });
});

describe('WorldBoardLoader', () => {
  it('renders the board once its snapshot arrives', async () => {
    const snapshot = buildWorldSnapshot(new Map([['^N225', bars(series([100, 97]), 'Asia/Tokyo')]]), NOW);
    render(await WorldBoardLoader({ load: async () => snapshot }));
    expect(screen.getByText('The world right now')).toBeTruthy();
  });

  const gaugesBoard = () => buildWorldSnapshot(new Map([['AUDUSD=X', bars([...Array.from({ length: 69 }, () => 0.65), 0.6526], 'Europe/London')]]), NOW);

  it('puts Crypto Fear and Greed with the gauges, linked and dated, so nothing the Home Markets tape carried is gone (Lyra-comms, 21 Dec)', async () => {
    render(await WorldBoardLoader({ load: async () => gaugesBoard(), loadMood: async () => ({ index: 23, label: 'Extreme Fear', capturedAt: '2026-12-20T22:17:00Z' }) }));
    const gauges = card('Rates, currencies, commodities');
    expect(gauges.textContent).toContain('Crypto Fear & Greed');
    expect(gauges.textContent).toContain('23 Extreme Fear');
    const source = within(gauges).getByRole('link', { name: 'alternative.me' });
    expect(source.getAttribute('href')).toBe('https://alternative.me/crypto/fear-and-greed-index/');
    // Dated by its own read, so the card's "unless dated" head never makes it Friday's.
    const read = source.parentElement!.querySelector('time')!;
    expect(read.getAttribute('datetime')).toBe('2026-12-20T22:17:00Z');
    expect(source.parentElement!.textContent).toMatch(/alternative\.me, read .+ time$/);
  });

  it("puts Lyra's Market mood under US shares, with its day and source, and leaves the crypto figure its own row", async () => {
    render(await WorldBoardLoader({
      load: async () => gaugesBoard(), loadMood: async () => ({ index: 23, label: 'Extreme Fear', capturedAt: '2026-12-20T22:17:00Z' }),
      loadShares: async () => ({ status: 'ok', latest: FOUR, before: DAY_BEFORE }),
    }));
    const shares = screen.getByRole('region', { name: 'US shares' });
    expect(within(shares).getByRole('img', { name: 'Market mood is 39 out of 100, Nervous' })).toBeTruthy();
    expect(shares.textContent).toContain('A mood gauge, not a signal to buy or sell.');
    expect(shares.textContent).toContain("Wed 23 Dec close · Lyra's sum from Yahoo Finance closes");
    expect(within(shares).getByRole('link', { name: /Market mood/ }).getAttribute('href')).toBe('/world/mood');
    expect(shares.textContent).toContain('From 4 of 5 parts');
    expect(shares.textContent).not.toContain('Crypto');
    expect(card('Rates, currencies, commodities').textContent).toContain('23 Extreme Fear');
  });

  it('draws the board without Market mood when it has no reading, fails, or is slow', async () => {
    const reads = [
      async () => ({ status: 'ok' as const, latest: THREE, before: FIVE }), async () => ({ status: 'failed' as const }), async () => ({ status: 'empty' as const }),
      async () => { throw new Error('down'); }, () => new Promise<never>(() => {}),
    ];
    for (const loadShares of reads) {
      render(await WorldBoardLoader({ load: async () => gaugesBoard(), loadMood: async () => null, loadShares, moodWaitMs: 5 }));
      expect(card('Rates, currencies, commodities')).toBeTruthy();
      expect(screen.queryByRole('region', { name: 'US shares' })).toBeNull();
      cleanup();
    }
  });

  it('keeps the board when the mood figure cannot be read', async () => {
    render(await WorldBoardLoader({ load: async () => gaugesBoard(), loadMood: async () => { throw new Error('snapshot down'); } }));
    expect(card('Rates, currencies, commodities')).toBeTruthy();
    expect(screen.queryByText('Crypto Fear & Greed')).toBeNull();
  });

  it('never waits on a slow mood read past its deadline', async () => {
    render(await WorldBoardLoader({ load: async () => gaugesBoard(), loadMood: () => new Promise(() => {}), moodWaitMs: 5 }));
    expect(card('Rates, currencies, commodities')).toBeTruthy();
    expect(screen.queryByText('Crypto Fear & Greed')).toBeNull();
    expect(MOOD_WAIT_MS).toBe(2_000);
  });

  it('shows the mood figure only from a live snapshot at most 3 hours old', () => {
    const now = Date.parse('2026-12-20T23:00:00Z');
    const market = { ...demoMarketContext, source: 'live' as const, fearGreedIndex: 23, fearGreedLabel: 'Extreme Fear' };
    const at = (iso: string) => moodFrom({ ...market, capturedAt: iso }, now);
    expect(at('2026-12-20T22:17:00Z')).toEqual({ index: 23, label: 'Extreme Fear', capturedAt: '2026-12-20T22:17:00Z' });
    expect(at('2026-12-20T20:00:00Z')).not.toBeNull();
    expect(at('2026-12-20T19:59:00Z')).toBeNull();
    expect(moodFrom({ ...market, capturedAt: '2026-12-20T22:17:00Z', fearGreedIndex: null }, now)).toBeNull();
    expect(moodFrom({ ...market, capturedAt: '2026-12-20T22:17:00Z', source: 'sample' }, now)).toBeNull();
  });

  it('renders nothing when the board cannot be read', async () => {
    const { container } = render(
      await WorldBoardLoader({
        load: async () => {
          throw new Error('source down');
        },
      }),
    );
    expect(container.innerHTML).toBe('');
  });
});
