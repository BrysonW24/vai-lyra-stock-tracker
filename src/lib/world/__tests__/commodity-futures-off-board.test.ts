/**
 * Silver, copper, natural gas and platinum futures are recorded for the Commodities page alone. They
 * are read and recorded like gold and crude oil, a question that names one finds it, and the
 * Commodities page reads a price for each once the recorder has its closes. They stay off the regional
 * board, so nothing a circle message prints (a region's line, Worth knowing, the facts a model is
 * grounded on) names them.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildWorldSnapshot, type DailyBars } from '../compute';
import { BOARD_INSTRUMENTS, instrumentsMentioned, WORLD_INSTRUMENTS } from '../instruments';
import { notableHtml, regionHtml, worldFactsText } from '../text';
import { readCommodityPrices, recordedCommodityFutures } from '../commodity-prices';
import { resetRecordedClosesForTests } from '../stored';

const NEW_FUTURES = [
  { symbol: 'SI=F', label: 'Silver' },
  { symbol: 'HG=F', label: 'Copper' },
  { symbol: 'NG=F', label: 'Natural gas' },
  { symbol: 'PL=F', label: 'Platinum' },
] as const;

// Absolute instants only: these pass on a UTC runner and in Sydney alike, this week and next.
const NOW = Date.parse('2026-12-24T03:00:00Z'); // 2:00 pm Sydney, 24 Dec
const DAY = 86_400;

/** Seventy flat daily closes at 100 that end with `tail`, the last one the New York evening before NOW. */
function bars(tail: number[]): DailyBars {
  const closes = [...Array.from({ length: 70 - tail.length }, () => 100), ...tail];
  const last = Date.parse('2026-12-23T22:00:00Z') / 1000;
  return { closes, times: closes.map((_, i) => last - (closes.length - 1 - i) * DAY), timezone: 'America/New_York', period: null };
}

describe('the four futures recorded for the Commodities page alone', () => {
  it('are in the contract as commodities, off the regional board, with gold and crude oil still on it', () => {
    for (const { symbol, label } of NEW_FUTURES) {
      const instrument = WORLD_INSTRUMENTS.find((entry) => entry.symbol === symbol);
      expect(instrument, symbol).toMatchObject({ label, kind: 'commodity', region: 'macro', offBoard: true });
      // Round the clock, like gold: no exchange row.
      expect(instrument?.exchange ?? null).toBeNull();
      expect(BOARD_INSTRUMENTS.some((entry) => entry.symbol === symbol)).toBe(false);
    }
    expect(BOARD_INSTRUMENTS.filter((entry) => entry.kind === 'commodity').map((entry) => entry.symbol)).toEqual(['GC=F', 'CL=F']);
  });

  it('never reach the board or a circle message, even on a day that would earn a line', () => {
    // Silver and gold both fall 8% on the day: gold earns its line, silver stays off.
    const fall = [100, 100, 100, 100, 100, 92];
    const map = new Map<string, DailyBars>([
      ['GC=F', bars(fall)],
      ['CL=F', bars([100, 100.5])],
      ...NEW_FUTURES.map(({ symbol }) => [symbol, bars(fall)] as [string, DailyBars]),
    ]);
    const snapshot = buildWorldSnapshot(map, NOW);
    const macro = snapshot.regions.find((region) => region.region === 'macro')!;
    expect(macro.moves.map((move) => move.label)).toEqual(['Gold', 'Crude oil']);
    expect(snapshot.notable.map((move) => move.label)).toContain('Gold');

    const sent = [regionHtml(macro), notableHtml(snapshot), worldFactsText(snapshot)].join('\n');
    expect(sent).toContain('Gold');
    for (const { label } of NEW_FUTURES) {
      expect(sent, label).not.toContain(label);
      expect(snapshot.notable.some((move) => move.label === label)).toBe(false);
    }
  });

  it('are not named as missing from the board when they could not be read', () => {
    const snapshot = buildWorldSnapshot(new Map([['GC=F', bars([100, 101])]]), NOW);
    expect(snapshot.missing).toContain('Crude oil');
    for (const { label } of NEW_FUTURES) expect(snapshot.missing).not.toContain(label);
  });

  it('are found when a question names one', () => {
    const asked = (text: string) => instrumentsMentioned(text).map((instrument) => instrument.symbol);
    expect(asked('how is silver doing')).toContain('SI=F');
    expect(asked('what did copper do this week')).toContain('HG=F');
    expect(asked('is natural gas up')).toContain('NG=F');
    expect(asked('platinum price')).toContain('PL=F');
    // Petrol at the pump is not the natural gas future.
    expect(asked('gas prices at the pump')).not.toContain('NG=F');
  });
});

describe('Commodities prices with six futures on record', () => {
  const URL_ = 'https://db.example.supabase.co';
  const KEY = 'anon-key';
  /** world_sessions rows as PostgREST returns them: a numeric column can arrive as text. */
  const rows = (symbol: string, closes: [string, number | string][]) => closes.map(([session_date, close]) => ({ symbol, session_date, close }));
  const answering = (body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));

  beforeEach(() => resetRecordedClosesForTests());

  it('reads all six in the one request', async () => {
    expect(recordedCommodityFutures().map((future) => future.name)).toEqual(['Gold', 'Silver', 'Copper', 'Crude oil', 'Natural gas', 'Platinum']);
    const fetchImpl = answering([]);
    await readCommodityPrices(NOW, fetchImpl, URL_, KEY);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const asked = decodeURIComponent((fetchImpl.mock.calls[0] as [string])[0]);
    for (const symbol of ['GC=F', 'SI=F', 'HG=F', 'CL=F', 'NG=F', 'PL=F']) expect(asked).toContain(`"${symbol}"`);
  });

  it('before the recorder has a close for the new four, shows gold and crude oil and no figure for the rest', async () => {
    // What Production holds on the day this ships: closes for the two futures already on record.
    const read = await readCommodityPrices(
      NOW,
      answering([...rows('GC=F', [['2026-12-22', '4500.0'], ['2026-12-23', '4545.0']]), ...rows('CL=F', [['2026-12-22', 60], ['2026-12-23', 58.5]])]),
      URL_,
      KEY,
    );
    expect(read.status === 'ok' && Object.keys(read.prices).sort()).toEqual(['Crude oil', 'Gold']);
  });

  it('gives each of the six its price, its day move and its unit once their closes are recorded', async () => {
    const read = await readCommodityPrices(
      NOW,
      answering([
        ...rows('GC=F', [['2026-12-22', '4500.0'], ['2026-12-23', '4545.0']]),
        ...rows('SI=F', [['2026-12-22', '42.00'], ['2026-12-23', '42.63']]),
        ...rows('HG=F', [['2026-12-22', '5.500'], ['2026-12-23', '5.445']]),
        ...rows('CL=F', [['2026-12-22', '60.0'], ['2026-12-23', '58.5']]),
        // A first close with nothing before it: the price shows, the move is not known, never 0.
        ...rows('NG=F', [['2026-12-22', '0'], ['2026-12-23', '3.109']]),
        ...rows('PL=F', [['2026-12-22', '1370.0'], ['2026-12-23', '1387.2']]),
      ]),
      URL_,
      KEY,
    );
    expect(read.status).toBe('ok');
    if (read.status !== 'ok') return;
    expect(read.prices.Silver).toEqual({ price: 42.63, dayPct: expect.closeTo(1.5, 6), session: '2026-12-23', per: 'troy ounce' });
    expect(read.prices.Copper).toEqual({ price: 5.445, dayPct: expect.closeTo(-1, 6), session: '2026-12-23', per: 'pound' });
    expect(read.prices['Natural gas']).toEqual({ price: 3.109, dayPct: null, session: '2026-12-23', per: 'million BTU' });
    expect(read.prices.Platinum).toMatchObject({ price: 1387.2, per: 'troy ounce' });
    expect(Object.keys(read.prices).sort()).toEqual(['Copper', 'Crude oil', 'Gold', 'Natural gas', 'Platinum', 'Silver']);
  });
});
