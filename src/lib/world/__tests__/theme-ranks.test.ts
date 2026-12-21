import { describe, expect, it } from 'vitest';
import { WORLD_THEMES, type WorldInstrument } from '../instruments';
import { toSeries } from '../stored';
import { rankThemes } from '../theme-ranks';

const ids = Object.keys(WORLD_THEMES).slice(0, 6);
const companies: WorldInstrument[] = ids.flatMap((theme) =>
  [1, 2, 3].map((n) => ({ symbol: `${theme}${n}`, label: theme, region: 'us' as const, market: 'United States', kind: 'stock' as const, themes: [theme] })),
);

/** Eleven closes: flat, then `before`% over the first five sessions and `now`% over the last five. */
const rows = (symbol: string, before: number, now: number, lastDay = 18) => {
  const mid = 100 * (1 + before / 100);
  const closes = [100, 100, 100, 100, 100, mid, mid, mid, mid, mid, mid * (1 + now / 100)];
  return closes.map((close, i) => ({ symbol, session_date: `2026-12-${String(lastDay - 10 + i).padStart(2, '0')}`, close }));
};
/** Theme k was (6 - k)% last week and, except the last one which jumps to first, the same this week. */
const stored = (skip: (symbol: string) => boolean = () => false) =>
  toSeries(companies.filter((c) => !skip(c.symbol)).flatMap((c) => {
    const k = ids.indexOf(c.themes![0]!);
    return rows(c.symbol, 6 - k, k === 5 ? 20 : 6 - k);
  }));

describe('rankThemes', () => {
  it('marks a theme that was outside the top five last week and is inside it now', () => {
    const read = rankThemes(stored(), companies);
    if (read.status !== 'ok') throw new Error('expected ranks');
    expect(read.asOf).toBe('2026-12-18');
    expect(read.usAsOf).toBe('2026-12-18');
    expect(read.themes[0]).toMatchObject({ theme: ids[5], rankNow: 1, rankWeekAgo: 6, newInTopFive: true, avg5d: 20, count: 3, down5d: 0 });
    expect(read.themes.filter((t) => t.newInTopFive)).toHaveLength(1);
    expect(read.themes.find((t) => t.theme === ids[4])).toMatchObject({ rankNow: 6, rankWeekAgo: 5, newInTopFive: false });
  });

  it('leaves out a theme left with fewer than three current companies', () => {
    const series = stored((symbol) => symbol === `${ids[0]}1`);
    series.set(`${ids[1]}1`, toSeries(rows(`${ids[1]}1`, 1, 1, 11)).get(`${ids[1]}1`)!); // a week old
    const read = rankThemes(series, companies);
    expect(read.status === 'ok' && read.themes.map((t) => t.theme).sort()).toEqual(ids.slice(2).sort());
  });

  it('is unavailable with nothing recorded, never an unchanged order', () => {
    expect(rankThemes(new Map(), companies)).toEqual({ status: 'unavailable' });
  });

  it('gives the newest US close apart from the newest close anywhere', () => {
    // An Australian name is recorded for Monday before New York has shut: the US names still run to Friday.
    const sydney: WorldInstrument = { symbol: 'SYD1', label: 'Sydney name', region: 'australia', market: 'Australia', kind: 'stock', themes: [ids[0]!] };
    const read = rankThemes(toSeries([...companies.flatMap((c) => rows(c.symbol, 1, 1)), ...rows('SYD1', 1, 1, 21)]), [...companies, sydney]);
    if (read.status !== 'ok') throw new Error('expected ranks');
    expect(read.asOf).toBe('2026-12-21');
    expect(read.usAsOf).toBe('2026-12-18');
    // With no US company recorded there is no US close to give.
    const alone = rankThemes(toSeries(['A', 'B', 'C'].flatMap((s) => rows(s, 1, 1))), ['A', 'B', 'C'].map((symbol) => ({ ...sydney, symbol })));
    expect(alone.status === 'ok' && alone.usAsOf).toBeNull();
  });
});
