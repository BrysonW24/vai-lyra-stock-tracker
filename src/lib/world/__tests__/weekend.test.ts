import { describe, expect, it } from 'vitest';
import { buildWorldSnapshot, dayChangeSince, type DailyBars } from '../compute';
import { WORLD_INSTRUMENTS } from '../instruments';
import { dayFact, notableHtml, regionHtml, sessionLabel, worldFactsText } from '../text';

// Absolute instants only. 2026-12-04 is a Friday.
const bars = (days: string[], closes: number[]): DailyBars => ({
  closes,
  times: days.map((day) => Date.parse(`${day}T12:00:00Z`) / 1000),
  timezone: 'UTC',
  period: null,
});

const WEEK = ['2026-11-27', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
const FLAT = [100, 100, 100, 100, 100, 100];

/** Friday's close for VIX and gold, and a coin whose last bars are `coinDays`. */
function macro(coinDays: string[], coinCloses: number[], now: string) {
  const map = new Map<string, DailyBars>([
    ['^VIX', bars(WEEK, [18, 18, 18, 18, 18, 18])],
    ['GC=F', bars(WEEK, FLAT)],
    ['BTC-USD', bars(coinDays, coinCloses)],
  ]);
  const snapshot = buildWorldSnapshot(map, Date.parse(now), WORLD_INSTRUMENTS.filter((instrument) => map.has(instrument.symbol)));
  return { snapshot, coin: snapshot.moves.find((move) => move.symbol === 'BTC-USD')!, region: snapshot.regions[0]! };
}

describe("a weekend move is not the day Friday's markets closed", () => {
  it("dates a coin's Saturday move, and names the day of the rows beside it", () => {
    const { snapshot, coin, region } = macro([...WEEK, '2026-12-05'], [...FLAT, 109.6], '2026-12-05T23:00:00Z');
    expect(coin.session).toBe('2026-12-05');
    expect(coin.priorSession).toBe('2026-12-04');
    expect(dayChangeSince(coin)).toBeNull();
    expect(regionHtml(region).split('\n')[0]).toContain(`${sessionLabel('2026-12-04')} unless dated`);
    expect(regionHtml(region)).toContain(`(+9.6%, ${sessionLabel('2026-12-05')})`);
    expect(notableHtml(snapshot)).toContain(`Bitcoin (${sessionLabel('2026-12-05')}): a sharp rise on the day`);
  });

  it('says what the change is measured from when the day between has no bar', () => {
    // Monday, with no bar for Sunday: +9.6% is two days' move, from Saturday's close.
    const { snapshot, coin, region } = macro([...WEEK, '2026-12-05', '2026-12-07'], [...FLAT, 100, 109.6], '2026-12-07T09:00:00Z');
    const saturday = sessionLabel('2026-12-05');
    expect(dayChangeSince(coin)).toBe('2026-12-05');
    expect(dayFact(coin)).toBe('since the 2026-12-05 close +9.6%');
    expect(regionHtml(region)).toContain(`+9.6% since the ${saturday} close`);
    expect(notableHtml(snapshot)).toContain(`a sharp rise since the ${saturday} close`);
    expect(notableHtml(snapshot)).not.toContain('on the day');
    expect(worldFactsText(snapshot)).not.toContain('on the day');
    expect(worldFactsText(snapshot)).not.toContain('day +9.6%');
  });

  it("leaves an exchange's Monday against Friday as the day's move", () => {
    const { snapshot } = macro([...WEEK, '2026-12-05'], [...FLAT, 100], '2026-12-07T22:00:00Z');
    const vix = snapshot.moves.find((move) => move.symbol === '^VIX')!;
    expect(dayChangeSince({ ...vix, session: '2026-12-07', priorSession: '2026-12-04' })).toBeNull();
  });

  it('gives every "worth knowing" line its day when the lines are from different sessions', () => {
    const map = new Map<string, DailyBars>([
      ['^VIX', bars(WEEK, [18, 18, 18, 18, 18, 30])],
      ['GC=F', bars(WEEK, FLAT)],
      ['BTC-USD', bars([...WEEK, '2026-12-05'], [...FLAT, 109.6])],
    ]);
    const snapshot = buildWorldSnapshot(map, Date.parse('2026-12-05T23:00:00Z'), WORLD_INSTRUMENTS.filter((instrument) => map.has(instrument.symbol)));
    const html = notableHtml(snapshot);
    expect(html).toContain(`VIX volatility (${sessionLabel('2026-12-04')})`);
    expect(html).toContain(`Bitcoin (${sessionLabel('2026-12-05')})`);
  });
});
